<?php

declare(strict_types=1);

namespace JaWitold\BetterApiDocBundle\Tests\App;

use JaWitold\BetterApiDocBundle\JaWitoldBetterApiDocBundle;
use Nelmio\ApiDocBundle\NelmioApiDocBundle;
use Psr\Log\NullLogger;
use Symfony\Bundle\FrameworkBundle\FrameworkBundle;
use Symfony\Bundle\FrameworkBundle\Kernel\MicroKernelTrait;
use Symfony\Bundle\TwigBundle\TwigBundle;
use Symfony\Component\DependencyInjection\Loader\Configurator\ContainerConfigurator;
use Symfony\Component\HttpKernel\Bundle\BundleInterface;
use Symfony\Component\HttpKernel\Kernel as BaseKernel;
use Symfony\Component\Routing\Loader\Configurator\RoutingConfigurator;

/**
 * The Bookshop API: demo of the docs page (composer demo) and the app of the tests.
 */
class Kernel extends BaseKernel
{
    use MicroKernelTrait;

    /**
     * @param array<string, mixed> $betterApiDoc
     * @param array<string, mixed> $documentation merged over the Nelmio documentation
     * @param array<string, mixed> $twig
     */
    public function __construct(
        string $environment = 'demo',
        private readonly array $betterApiDoc = ['sign_in' => ['path' => '/login', 'renew_path' => '/token']],
        private readonly array $documentation = ['components' => ['securitySchemes' => ['Bearer' => ['type' => 'http', 'scheme' => 'bearer']]]],
        private readonly array $twig = [],
    ) {
        parent::__construct($environment, true);
    }

    /**
     * @return iterable<BundleInterface>
     */
    #[\Override]
    public function registerBundles(): iterable
    {
        return [new FrameworkBundle(), new TwigBundle(), new NelmioApiDocBundle(), new JaWitoldBetterApiDocBundle()];
    }

    #[\Override]
    public function getProjectDir(): string
    {
        return \dirname(__DIR__, 2);
    }

    #[\Override]
    public function getCacheDir(): string
    {
        return sprintf('%s/var/cache/%s-%s', $this->getProjectDir(), $this->environment, substr(hash('sha256', serialize([$this->betterApiDoc, $this->documentation, $this->twig, self::VERSION])), 0, 12));
    }

    #[\Override]
    public function getLogDir(): string
    {
        return $this->getProjectDir() . '/var/log';
    }

    protected function configureContainer(ContainerConfigurator $container): void
    {
        $container->extension('framework', [
            'secret' => 'bookshop',
            'http_method_override' => false,
            'handle_all_throwables' => true,
            'php_errors' => ['log' => true],
            'assets' => ['enabled' => true],
            'property_access' => ['enabled' => true],
            'property_info' => ['enabled' => true],
            'serializer' => ['enabled' => true],
            'validation' => ['enabled' => true, 'email_validation_mode' => 'html5'],
        ]);
        $container->extension('twig', ['strict_variables' => true, ...$this->twig]);
        $container->extension('better_api_doc', $this->betterApiDoc);
        $container->extension('nelmio_api_doc', [
            'documentation' => [
                'info' => ['title' => 'Bookshop API', 'version' => '1.4.0'],
                'tags' => [
                    ['name' => 'Books', 'description' => 'Everything on the shelves. A **book** has one author and a price in cents.'],
                    ['name' => 'Authors'],
                    ['name' => 'Orders', 'description' => 'An **order** is `new` until it is paid, then `shipped`.'],
                ],
                'security' => [['Bearer' => []]],
                ...$this->documentation,
            ],
            'areas' => ['path_patterns' => ['^/v1/']],
        ]);

        $services = $container->services();
        $services->set('logger', NullLogger::class);
        $services
            ->defaults()->autowire()->autoconfigure()
            ->load(__NAMESPACE__ . '\Controller\\', __DIR__ . '/Controller/');
    }

    protected function configureRoutes(RoutingConfigurator $routes): void
    {
        $routes->import(__DIR__ . '/Controller/', 'attribute');
        $routes->add('docs', '/docs')->controller('nelmio_api_doc.controller.swagger_ui')->methods(['GET']);
    }
}
