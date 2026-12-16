<?php

declare(strict_types=1);

namespace JaWitold\BetterApiDocBundle\Changes;

use Symfony\Component\Filesystem\Filesystem;
use Symfony\Component\Process\ExecutableFinder;
use Symfony\Component\Process\Process;

class Oasdiff
{
    public const VERSION = '1.32.1';

    private const URL = 'https://github.com/oasdiff/oasdiff/releases/download/v%1$s/oasdiff_%1$s_%2$s.tar.gz';

    private const CHECKSUMS = [
        'darwin_all' => 'e4d74b7e2dfb9d4819e7fc720c905ec86547e4637ac270a2b0187c0f1fb7187e',
        'linux_amd64' => '7c8939fc49b75ee11fec66a5b83b37a2fca6aee109fed85013b1ba2ac2a1ee7f',
        'linux_arm64' => '32fff58a120f75a723d6c2422444691c37fa6813fed61d23f53dbcb604b30f6d',
    ];

    public function __construct(
        private readonly string|null $binary,
        private readonly string $downloadDir,
    ) {}

    /**
     * @return list<array<array-key, mixed>>
     */
    public function changelog(string $baseSpec, string $headSpec): array
    {
        $process = new Process([$this->binary(), 'changelog', $baseSpec, $headSpec, '--format', 'json']);
        $process->setTimeout(300);
        $process->run();

        if (!$process->isSuccessful()) {
            throw new ChangesException('oasdiff failed: ' . trim($process->getErrorOutput() ?: $process->getOutput()));
        }

        $changelog = json_decode($process->getOutput() ?: '[]', true);

        if (!is_array($changelog)) {
            throw new ChangesException('oasdiff did not print a JSON changelog.');
        }

        return array_values(array_filter($changelog, is_array(...)));
    }

    private function binary(): string
    {
        $binary = ($this->binary ?? '') ?: (new ExecutableFinder())->find('oasdiff');

        return $binary ?? $this->download();
    }

    private function download(): string
    {
        $binary = sprintf('%s/oasdiff-%s', $this->downloadDir, self::VERSION);

        if (is_file($binary)) {
            return $binary;
        }

        $platform = match (PHP_OS_FAMILY) {
            'Darwin' => 'darwin_all',
            'Linux' => 'linux_' . (in_array(php_uname('m'), ['aarch64', 'arm64'], true) ? 'arm64' : 'amd64'),
            default => throw new ChangesException('Install oasdiff (https://github.com/oasdiff/oasdiff) and put it in PATH: it is downloaded by itself only on Linux and macOS.'),
        };

        $archive = @file_get_contents($url = sprintf(self::URL, self::VERSION, $platform));

        if (false === $archive) {
            throw new ChangesException(sprintf('Could not download %s. Install oasdiff yourself and put it in PATH.', $url));
        }

        if (!hash_equals(self::CHECKSUMS[$platform], hash('sha256', $archive))) {
            throw new ChangesException(sprintf('The checksum of %s is wrong, the download was thrown away.', $url));
        }

        $filesystem = new Filesystem();
        $temporary = sprintf('%s/download-%s', $this->downloadDir, bin2hex(random_bytes(6)));

        try {
            $filesystem->dumpFile($temporary . '/oasdiff.tar.gz', $archive);
            (new Process(['tar', '-xzf', 'oasdiff.tar.gz', 'oasdiff'], $temporary))->mustRun();
            $filesystem->rename($temporary . '/oasdiff', $binary, true);
        } finally {
            $filesystem->remove($temporary);
        }

        return $binary;
    }
}
