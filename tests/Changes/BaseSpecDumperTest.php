<?php

declare(strict_types=1);

namespace JaWitold\BetterApiDocBundle\Tests\Changes;

use JaWitold\BetterApiDocBundle\Changes\BaseSpecDumper;
use JaWitold\BetterApiDocBundle\Changes\ChangesException;
use PHPUnit\Framework\Attributes\CoversClass;
use PHPUnit\Framework\Attributes\TestWith;
use PHPUnit\Framework\TestCase;
use Symfony\Component\Filesystem\Filesystem;
use Symfony\Component\Process\Process;

#[CoversClass(BaseSpecDumper::class)]
class BaseSpecDumperTest extends TestCase
{
    private const CONSOLE = <<<'PHP'
        <?php
        require __DIR__ . '/../vendor/autoload.php';
        echo json_encode(['version' => App\Version::NAME, 'library' => Library\Name::VALUE, 'arguments' => array_slice($argv, 1)]);
        PHP;

    private Filesystem $filesystem;
    private string $repository;

    protected function setUp(): void
    {
        $this->filesystem = new Filesystem();
        $this->repository = sys_get_temp_dir() . '/better-api-doc-test-' . bin2hex(random_bytes(6));
        $this->filesystem->mkdir($this->repository);
        $this->execute('git', 'init', '-q', '-b', 'main');
    }

    protected function tearDown(): void
    {
        $this->filesystem->remove($this->repository);
    }

    #[TestWith([''])]
    #[TestWith(['/backend/app'])]
    public function testDumpsWithTheCodeOfTheOldCommitAndTheInstalledPackages(string $subdirectory): void
    {
        $app = $this->repository . $subdirectory;
        $this->commitApp($app, 'old', '2026-01-01T10:00:00Z');
        $this->execute('git', 'tag', 'v1');
        $this->commitApp($app, 'new', '2026-01-05T10:00:00Z');
        $this->filesystem->dumpFile($app . '/vendor/library/name/Name.php', "<?php\nnamespace Library;\nclass Name { const VALUE = 'installed'; }\n");
        $this->execute('composer', 'dump-autoload', '--quiet', '--working-dir=' . $app);
        $before = glob(sys_get_temp_dir() . '/better-api-doc-*');

        $dumper = new BaseSpecDumper($app);

        foreach (['v1', $dumper->commitBefore('2026-01-03T00:00:00Z')] as $commit) {
            static::assertSame(
                ['version' => 'old', 'library' => 'installed', 'arguments' => ['nelmio:apidoc:dump', '--format=json', '--area=internal']],
                json_decode($dumper->dump($commit, 'internal'), true),
            );
        }
        static::assertSame('2026-01-01T10:00:00+00:00', $dumper->dateOf('v1')->format(DATE_ATOM));
        static::assertSame($before, glob(sys_get_temp_dir() . '/better-api-doc-*'));
        static::assertSame('', $this->execute('git', 'status', '--porcelain', '--untracked-files=no'));
    }

    public function testExplainsMissingHistory(): void
    {
        $this->commitApp($this->repository, 'old', '2026-01-05T10:00:00Z');

        $this->expectExceptionObject(new ChangesException('There is no commit from before "2026-01-01". In a shallow clone, fetch the full history first (GitHub Actions: fetch-depth: 0, GitLab CI: GIT_DEPTH: 0).'));

        (new BaseSpecDumper($this->repository))->commitBefore('2026-01-01');
    }

    #[TestWith(['nowhere'])]
    #[TestWith(['--output=/tmp/x'])]
    public function testRejectsUnknownCommits(string $commit): void
    {
        $this->commitApp($this->repository, 'old', '2026-01-05T10:00:00Z');

        $this->expectException(ChangesException::class);
        $this->expectExceptionMessage(sprintf('Commit "%s" is not in this repository.', $commit));

        (new BaseSpecDumper($this->repository))->dump($commit, 'default');
    }

    private function commitApp(string $app, string $version, string $date): void
    {
        $this->filesystem->dumpFile($app . '/bin/console', self::CONSOLE);
        $this->filesystem->dumpFile($app . '/src/Version.php', sprintf("<?php\nnamespace App;\nclass Version { const NAME = '%s'; }\n", $version));
        $this->filesystem->dumpFile($app . '/composer.json', '{"autoload": {"psr-4": {"App\\\": "src/", "Library\\\": "vendor/library/name/"}}}');
        $this->filesystem->dumpFile($app . '/composer.lock', '{"content-hash": "0", "packages": [], "packages-dev": []}');
        $this->filesystem->dumpFile($app . '/.gitignore', "/vendor/\n");
        $this->execute('git', 'add', '.');
        (new Process(['git', '-c', 'user.name=Test', '-c', 'user.email=test@example.com', '-c', 'commit.gpgsign=false', 'commit', '-qm', $version], $this->repository, ['GIT_COMMITTER_DATE' => $date, 'GIT_AUTHOR_DATE' => $date]))->mustRun();
    }

    private function execute(string ...$command): string
    {
        return (new Process(array_values($command), $this->repository))->mustRun()->getOutput();
    }
}
