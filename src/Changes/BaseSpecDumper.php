<?php

declare(strict_types=1);

namespace JaWitold\BetterApiDocBundle\Changes;

use Symfony\Component\Filesystem\Filesystem;
use Symfony\Component\Process\ExecutableFinder;
use Symfony\Component\Process\PhpExecutableFinder;
use Symfony\Component\Process\Process;

/**
 * Dumps the OpenAPI document of an older commit by running that commit's own console in a temporary copy.
 */
class BaseSpecDumper
{
    private readonly Filesystem $filesystem;

    public function __construct(
        private readonly string $projectDir,
    ) {
        $this->filesystem = new Filesystem();
    }

    public function commitBefore(string $since): string
    {
        $commit = $this->git('rev-list', '-1', '--first-parent', '--before=' . $since, 'HEAD');

        if ('' === $commit) {
            throw new ChangesException(sprintf('There is no commit from before "%s". In a shallow clone, fetch the full history first (GitHub Actions: fetch-depth: 0, GitLab CI: GIT_DEPTH: 0).', $since));
        }

        return $commit;
    }

    public function dateOf(string $commit): \DateTimeImmutable
    {
        return new \DateTimeImmutable($this->git('show', '-s', '--format=%cI', $this->resolve($commit)));
    }

    public function dump(string $commit, string $area): string
    {
        $checkout = sprintf('%s/better-api-doc-%s', sys_get_temp_dir(), bin2hex(random_bytes(6)));

        try {
            $this->filesystem->mkdir($checkout, 0o700);
            $root = $this->git('rev-parse', '--show-toplevel');
            $appDir = rtrim($checkout . '/' . $this->git('rev-parse', '--show-prefix'), '/');

            $this->run(['git', 'archive', '--format=tar', '--output=' . $checkout . '.tar', $this->resolve($commit)], $root);
            $this->run(['tar', '-xf', $checkout . '.tar', '-C', $checkout], $root);

            if (!is_file($appDir . '/bin/console')) {
                throw new ChangesException(sprintf('Commit %s has no bin/console.', $commit));
            }

            $this->installVendor($appDir);

            return $this->run([$this->php(), 'bin/console', 'nelmio:apidoc:dump', '--format=json', '--area=' . $area], $appDir);
        } finally {
            $this->filesystem->remove([$checkout, $checkout . '.tar']);
        }
    }

    /**
     * With equal dependencies the packages are linked. vendor/composer and vendor/autoload*.php are copied, because they
     * find the project root from their own location: linked ones would load the current src/.
     */
    private function installVendor(string $appDir): void
    {
        $vendor = $this->projectDir . '/vendor';

        if (!is_dir($vendor) || !$this->hasSameLock($appDir)) {
            $this->composer($appDir, 'install', '--no-interaction', '--no-scripts', '--no-progress', '--prefer-dist');

            return;
        }

        $this->filesystem->mkdir($appDir . '/vendor');

        foreach (new \FilesystemIterator($vendor) as $entry) {
            assert($entry instanceof \SplFileInfo);
            $target = $appDir . '/vendor/' . $entry->getFilename();

            if ('composer' === $entry->getFilename()) {
                $this->filesystem->mirror($entry->getPathname(), $target);
            } elseif ($entry->isDir()) {
                $this->filesystem->symlink($entry->getPathname(), $target);
            } else {
                $this->filesystem->copy($entry->getPathname(), $target);
            }
        }

        $this->composer($appDir, 'dump-autoload', '--no-scripts', '--optimize');
    }

    private function hasSameLock(string $appDir): bool
    {
        $locks = [$this->projectDir . '/composer.lock', $appDir . '/composer.lock'];

        return is_file($locks[0]) && is_file($locks[1]) && file_get_contents($locks[0]) === file_get_contents($locks[1]);
    }

    private function resolve(string $commit): string
    {
        try {
            return $this->git('rev-parse', '--verify', '--quiet', '--end-of-options', $commit . '^{commit}');
        } catch (ChangesException) {
            throw new ChangesException(sprintf('Commit "%s" is not in this repository. In a shallow clone, fetch it or the full history first.', $commit));
        }
    }

    private function git(string ...$arguments): string
    {
        return trim($this->run(['git', ...array_values($arguments)], $this->projectDir));
    }

    private function composer(string $appDir, string ...$arguments): void
    {
        $composer = (new ExecutableFinder())->find('composer') ?? throw new ChangesException('Composer is not in PATH.');

        $this->run([$composer, ...array_values($arguments)], $appDir);
    }

    private function php(): string
    {
        return (new PhpExecutableFinder())->find(false) ?: 'php';
    }

    /**
     * @param list<string> $command
     */
    private function run(array $command, string $directory): string
    {
        $process = new Process($command, $directory);
        $process->setTimeout(900);
        $process->run();

        if (!$process->isSuccessful()) {
            throw new ChangesException(sprintf("%s failed:\n%s", $process->getCommandLine(), trim($process->getErrorOutput() ?: $process->getOutput())));
        }

        return $process->getOutput();
    }
}
