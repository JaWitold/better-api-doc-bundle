<?php

declare(strict_types=1);

namespace JaWitold\BetterApiDocBundle\Tests;

use Composer\Autoload\ClassLoader;
use JaWitold\BetterApiDocBundle\JaWitoldBetterApiDocBundle;
use JaWitold\BetterApiDocBundle\Tests\App\Kernel;
use JaWitold\BetterApiDocBundle\Twig\BetterApiDocExtension;
use PHPUnit\Framework\Attributes\CoversClass;
use PHPUnit\Framework\Attributes\RunInSeparateProcess;
use PHPUnit\Framework\Attributes\TestWith;
use PHPUnit\Framework\TestCase;
use Symfony\Bundle\FrameworkBundle\Console\Application;
use Symfony\Component\DomCrawler\Crawler;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\Process\Process;

#[CoversClass(JaWitoldBetterApiDocBundle::class)]
#[CoversClass(BetterApiDocExtension::class)]
class PageTest extends TestCase
{
    private const BEARER = ['components' => ['securitySchemes' => ['bearerAuth' => ['type' => 'http', 'scheme' => 'Bearer']]]];

    private string $changesFile;

    protected function setUp(): void
    {
        $this->changesFile = sys_get_temp_dir() . '/better-api-doc-changes-' . bin2hex(random_bytes(6)) . '.json';
    }

    protected function tearDown(): void
    {
        @unlink($this->changesFile);
        restore_exception_handler();
    }

    public function testReplacesNelmioPageWithoutAnyConfiguration(): void
    {
        $page = $this->page(new Kernel('test', [], self::BEARER));

        static::assertSame('Bookshop API', trim($page->filter('header a[href="/docs"] h1')->text()));
        static::assertSame(['test', '1.4.0', 'OAS 3.0'], $page->filter('header li')->extract(['_text']));
        static::assertSame(['Go to…', 'Request history', 'Sign in'], $page->filterXPath('//header//button[@hidden][@aria-haspopup="dialog"]/span[1]')->extract(['_text']));
        static::assertStringContainsString('html.dark-mode', $page->filter('head style')->text());
        static::assertCount(0, $page->filterXPath('//link[@rel="stylesheet"][not(starts-with(@href, "https://cdn.jsdelivr.net/"))]'));
    }

    public function testConfiguresSwaggerUiForLargeApis(): void
    {
        static::assertSame(
            ['layout' => 'BaseLayout', 'docExpansion' => 'none', 'filter' => true, 'deepLinking' => true, 'defaultModelsExpandDepth' => 0],
            $this->json($this->page(new Kernel('test', [], self::BEARER)), '/\.\.\.(\{.*\}),$/m'),
        );
    }

    public function testOffersOnlyPastedTokensByDefault(): void
    {
        static::assertSame(
            ['scheme' => 'bearerAuth', 'path' => null, 'renewPath' => null, 'usernameField' => 'username', 'passwordField' => 'password', 'tokenField' => 'token', 'testLogin' => null],
            $this->auth(new Kernel('test', [], self::BEARER)),
        );
    }

    public function testPassesSignInConfiguration(): void
    {
        $auth = $this->auth(new Kernel('test', ['sign_in' => [
            'path' => '/auth/login',
            'renew_path' => '/auth/renew',
            'username_field' => 'email',
            'password_field' => 'secret',
            'token_field' => 'jwt',
            'test_login' => ['username' => 'dev@example.com', 'password' => '</script>'],
        ]], self::BEARER));

        static::assertSame([
            'scheme' => 'bearerAuth',
            'path' => '/auth/login',
            'renewPath' => '/auth/renew',
            'usernameField' => 'email',
            'passwordField' => 'secret',
            'tokenField' => 'jwt',
            'testLogin' => ['username' => 'dev@example.com', 'password' => '</script>'],
        ], $auth);
    }

    /**
     * @param array<string, string|null> $signIn
     */
    #[TestWith([['path' => '/login'], '', 'secret'])]
    #[TestWith([['path' => null], 'dev', 'secret'])]
    public function testPrintsNoTestLoginUnlessItCanBeUsed(array $signIn, string $username, string $password): void
    {
        $auth = $this->auth(new Kernel('test', ['sign_in' => [...$signIn, 'test_login' => ['username' => $username, 'password' => $password]]], self::BEARER));

        static::assertArrayHasKey('testLogin', (array) $auth);
        static::assertNull(((array) $auth)['testLogin']);
    }

    public function testHidesAccountMenuWithoutBearerScheme(): void
    {
        $page = $this->page($kernel = new Kernel('test', [], ['security' => [], 'components' => ['securitySchemes' => ['Key' => ['type' => 'apiKey', 'in' => 'header', 'name' => 'X-Key']]]]));

        static::assertCount(0, $page->filter('.api-doc-session'));
        static::assertCount(1, $page->filter('header button.api-doc-menu__theme'));
        static::assertNull($this->auth($kernel));
    }

    public function testPassesApiChanges(): void
    {
        $changes = ['generatedAt' => '2026-01-08T00:00:00+00:00', 'since' => null, 'operations' => ['GET /v1/books' => ['type' => 'updated', 'changes' => ['</script>']]]];
        file_put_contents($this->changesFile, json_encode($changes));

        static::assertSame($changes, $this->changes());
    }

    #[TestWith([null])]
    #[TestWith(['not json'])]
    public function testShowsNoMarkersWithoutUsableChanges(string|null $content): void
    {
        if (null !== $content) {
            file_put_contents($this->changesFile, $content);
        }

        static::assertNull($this->changes());
    }

    public function testAppCanOverrideThePage(): void
    {
        $page = $this->page(new Kernel('test', [], self::BEARER, ['default_path' => __DIR__ . '/App/templates']));

        static::assertSame('Our own title', $page->filter('title')->text());
        static::assertCount(1, $page->filter('.api-doc-header'));
    }

    #[RunInSeparateProcess]
    public function testShowsMarkersWithoutTheCommandWhenSymfonyProcessIsMissing(): void
    {
        foreach (ClassLoader::getRegisteredLoaders() as $loader) {
            $loader->unregister();
            spl_autoload_register(static function (string $class) use ($loader): void {
                if (!str_starts_with($class, 'Symfony\Component\Process\\')) {
                    $loader->loadClass($class);
                }
            });
        }
        static::assertFalse(class_exists(Process::class));
        file_put_contents($this->changesFile, '{"operations": {}}');

        static::assertSame(['operations' => []], $this->changes());
        static::assertFalse((new Application(new Kernel('test', ['changes' => ['file' => $this->changesFile]], self::BEARER)))->has('better-api-doc:changes'));
    }

    private function changes(): mixed
    {
        return $this->json($this->page(new Kernel('test', ['changes' => ['file' => $this->changesFile]], self::BEARER)), '/apiDocChanges\((.*)\);$/m');
    }

    private function auth(Kernel $kernel): mixed
    {
        return $this->json($this->page($kernel), '/const authOptions = (.*);$/m');
    }

    private function json(Crawler $page, string $pattern): mixed
    {
        static::assertSame(1, preg_match($pattern, $page->filter('body > script')->last()->text(normalizeWhitespace: false), $matches));

        return json_decode($matches[1], true, flags: JSON_THROW_ON_ERROR);
    }

    private function page(Kernel $kernel): Crawler
    {
        $response = $kernel->handle(Request::create('/docs'));
        static::assertSame(200, $response->getStatusCode(), (string) $response->getContent());

        return new Crawler((string) $response->getContent(), 'http://localhost/docs');
    }
}
