<?php

declare(strict_types=1);

namespace JaWitold\BetterApiDocBundle\Twig;

use Twig\Extension\AbstractExtension;
use Twig\TwigFunction;

class BetterApiDocExtension extends AbstractExtension
{
    /**
     * @param array{path: string|null, renew_path: string|null, username_field: string, password_field: string, token_field: string, test_login: array{username: string|null, password: string|null}} $signIn
     */
    public function __construct(
        private readonly array $signIn,
        private readonly string $changesFile,
    ) {}

    #[\Override]
    public function getFunctions(): array
    {
        return [
            new TwigFunction('better_api_doc_auth', $this->auth(...)),
            new TwigFunction('better_api_doc_changes', $this->changes(...)),
        ];
    }

    /**
     * @param array<array-key, mixed> $spec
     *
     * @return array{scheme: string, path: string|null, renewPath: string|null, usernameField: string, passwordField: string, tokenField: string, testLogin: array{username: string, password: string}|null}|null null when the API has no HTTP bearer scheme
     */
    public function auth(array $spec): array|null
    {
        if (null === $scheme = $this->bearerScheme($spec)) {
            return null;
        }

        $path = ($this->signIn['path'] ?? '') ?: null;
        ['username' => $username, 'password' => $password] = $this->signIn['test_login'];

        return [
            'scheme' => $scheme,
            'path' => $path,
            'renewPath' => ($this->signIn['renew_path'] ?? '') ?: null,
            'usernameField' => $this->signIn['username_field'],
            'passwordField' => $this->signIn['password_field'],
            'tokenField' => $this->signIn['token_field'],
            'testLogin' => null !== $path && '' !== ($username ?? '') ? ['username' => $username, 'password' => $password ?? ''] : null,
        ];
    }

    /**
     * @return array<array-key, mixed>|null
     */
    public function changes(): array|null
    {
        $changes = is_file($this->changesFile) ? json_decode((string) file_get_contents($this->changesFile), true) : null;

        return is_array($changes) ? $changes : null;
    }

    /**
     * @param array<array-key, mixed> $spec
     */
    private function bearerScheme(array $spec): string|null
    {
        $components = $spec['components'] ?? null;
        $schemes = is_array($components) ? $components['securitySchemes'] ?? null : null;

        foreach (is_array($schemes) ? $schemes : [] as $name => $scheme) {
            if (is_array($scheme) && 'http' === ($scheme['type'] ?? null) && is_string($scheme['scheme'] ?? null) && 'bearer' === strtolower($scheme['scheme'])) {
                return (string) $name;
            }
        }

        return null;
    }
}
