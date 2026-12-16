<?php

declare(strict_types=1);

namespace JaWitold\BetterApiDocBundle\Tests\Command;

use JaWitold\BetterApiDocBundle\Command\ChangesCommand;
use JaWitold\BetterApiDocBundle\Tests\App\Kernel;
use PHPUnit\Framework\Attributes\CoversClass;
use PHPUnit\Framework\TestCase;
use Symfony\Bundle\FrameworkBundle\Console\Application;
use Symfony\Component\Console\Command\Command;
use Symfony\Component\Console\Tester\CommandTester;
use Symfony\Component\Filesystem\Filesystem;

#[CoversClass(ChangesCommand::class)]
class ChangesCommandTest extends TestCase
{
    private Filesystem $filesystem;
    private string $directory;

    protected function setUp(): void
    {
        $this->filesystem = new Filesystem();
        $this->directory = sys_get_temp_dir() . '/better-api-doc-test-' . bin2hex(random_bytes(6));
        $this->filesystem->dumpFile($this->directory . '/base-spec.json', '{"openapi": "3.0.0", "info": {"title": "Old", "version": "1"}, "paths": {}}');
        $this->filesystem->dumpFile($this->directory . '/oasdiff', <<<SH
            #!/bin/sh
            cp "$2" "{$this->directory}/compared-base.json"
            cp "$3" "{$this->directory}/compared-head.json"
            echo '[{"id": "endpoint-added", "text": "endpoint added", "level": 1, "operation": "GET", "path": "/v1/books"}]'
            SH);
        $this->filesystem->chmod($this->directory . '/oasdiff', 0o755);
    }

    protected function tearDown(): void
    {
        $this->filesystem->remove($this->directory);
        restore_exception_handler();
    }

    public function testWritesTheChangesForTheDocsPage(): void
    {
        $tester = $this->execute(['--base-spec' => $this->directory . '/base-spec.json', '--changelog' => $this->directory . '/changelog.json']);

        static::assertSame(Command::SUCCESS, $tester->getStatusCode(), $tester->getDisplay());
        $changes = $this->read('changes.json');
        static::assertEqualsCanonicalizing(['generatedAt', 'since', 'operations'], array_keys($changes));
        static::assertNull($changes['since']);
        static::assertSame(['GET /v1/books' => ['type' => 'new', 'changes' => []]], $changes['operations']);
        static::assertSame('endpoint added', ((array) $this->read('changelog.json')[0])['text']);
    }

    public function testComparesOnlyTheShape(): void
    {
        $this->execute(['--base-spec' => $this->directory . '/base-spec.json']);

        static::assertSame($this->read('compared-head.json')['info'], $this->read('compared-base.json')['info']);
        static::assertStringContainsString('"paths":{}', (string) file_get_contents($this->directory . '/compared-base.json'));
    }

    public function testKeepsThePreviousFileWhenItFails(): void
    {
        $this->filesystem->dumpFile($this->directory . '/changes.json', '"previous"');

        $tester = $this->execute(['--base-spec' => $this->directory . '/missing.json']);

        static::assertSame(Command::FAILURE, $tester->getStatusCode());
        static::assertStringContainsString('missing.json', $tester->getDisplay());
        static::assertSame('"previous"', file_get_contents($this->directory . '/changes.json'));
    }

    public function testReportsUnknownArea(): void
    {
        $tester = $this->execute(['--area' => 'nowhere']);

        static::assertSame(Command::FAILURE, $tester->getStatusCode());
        static::assertStringContainsString('Area "nowhere" is not supported.', $tester->getDisplay());
    }

    /**
     * @param array<string, string> $options
     */
    private function execute(array $options): CommandTester
    {
        $application = new Application(new Kernel('test', ['changes' => ['file' => $this->directory . '/changes.json', 'oasdiff' => $this->directory . '/oasdiff']]));
        $tester = new CommandTester($application->find('better-api-doc:changes'));
        $tester->execute($options);

        return $tester;
    }

    /**
     * @return array<array-key, mixed>
     */
    private function read(string $file): array
    {
        return (array) json_decode((string) file_get_contents($this->directory . '/' . $file), true, flags: JSON_THROW_ON_ERROR);
    }
}
