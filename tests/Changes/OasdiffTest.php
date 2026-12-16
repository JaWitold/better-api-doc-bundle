<?php

declare(strict_types=1);

namespace JaWitold\BetterApiDocBundle\Tests\Changes;

use JaWitold\BetterApiDocBundle\Changes\ChangesException;
use JaWitold\BetterApiDocBundle\Changes\Oasdiff;
use PHPUnit\Framework\Attributes\CoversClass;
use PHPUnit\Framework\Attributes\Group;
use PHPUnit\Framework\Attributes\TestWith;
use PHPUnit\Framework\TestCase;
use Symfony\Component\Filesystem\Filesystem;

#[CoversClass(Oasdiff::class)]
class OasdiffTest extends TestCase
{
    private string $directory;

    protected function setUp(): void
    {
        $this->directory = sys_get_temp_dir() . '/better-api-doc-test-' . bin2hex(random_bytes(6));
        (new Filesystem())->mkdir($this->directory);
    }

    protected function tearDown(): void
    {
        (new Filesystem())->remove($this->directory);
    }

    public function testReadsTheChangelogOfTheConfiguredBinary(): void
    {
        static::assertSame([['id' => 'changelog base.json head.json --format json']], $this->oasdiff('echo "[{\"id\": \"$*\"}]"')->changelog('base.json', 'head.json'));
    }

    #[TestWith(['echo "bad spec" >&2; exit 102', 'oasdiff failed: bad spec'])]
    #[TestWith(['echo oops', 'oasdiff did not print a JSON changelog.'])]
    public function testReportsFailures(string $script, string $message): void
    {
        $this->expectExceptionObject(new ChangesException($message));

        $this->oasdiff($script)->changelog('base.json', 'head.json');
    }

    #[Group('network')]
    public function testDownloadsThePinnedRelease(): void
    {
        $path = getenv('PATH');
        putenv('PATH=/usr/bin:/bin');

        try {
            $spec = ['openapi' => '3.0.0', 'info' => ['title' => 'Books', 'version' => '1'], 'paths' => new \stdClass()];
            file_put_contents($this->directory . '/base.json', json_encode($spec));
            $spec['paths'] = ['/books' => ['get' => ['responses' => ['200' => ['description' => 'Books']]]]];
            file_put_contents($this->directory . '/head.json', json_encode($spec));

            $changelog = (new Oasdiff(null, $this->directory . '/bin'))->changelog($this->directory . '/base.json', $this->directory . '/head.json');
        } finally {
            putenv('PATH=' . $path);
        }

        static::assertSame(['endpoint-added'], array_column($changelog, 'id'));
        static::assertSame([$this->directory . '/bin/oasdiff-' . Oasdiff::VERSION], glob($this->directory . '/bin/*'));
    }

    private function oasdiff(string $script): Oasdiff
    {
        file_put_contents($this->directory . '/oasdiff', "#!/bin/sh\n" . $script . "\n");
        chmod($this->directory . '/oasdiff', 0o755);

        return new Oasdiff($this->directory . '/oasdiff', $this->directory);
    }
}
