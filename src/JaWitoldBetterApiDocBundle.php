<?php

declare(strict_types=1);

namespace JaWitold\BetterApiDocBundle;

use JaWitold\BetterApiDocBundle\Changes\BaseSpecDumper;
use JaWitold\BetterApiDocBundle\Changes\ChangeSummary;
use JaWitold\BetterApiDocBundle\Changes\Oasdiff;
use JaWitold\BetterApiDocBundle\Command\ChangesCommand;
use JaWitold\BetterApiDocBundle\Twig\BetterApiDocExtension;
use Symfony\Component\Config\Definition\Configurator\DefinitionConfigurator;
use Symfony\Component\DependencyInjection\ContainerBuilder;
use Symfony\Component\DependencyInjection\Loader\Configurator\ContainerConfigurator;
use Symfony\Component\HttpKernel\Bundle\AbstractBundle;
use Symfony\Component\Process\Process;

use function Symfony\Component\DependencyInjection\Loader\Configurator\service;

class JaWitoldBetterApiDocBundle extends AbstractBundle
{
    protected string $extensionAlias = 'better_api_doc';

    #[\Override]
    public function configure(DefinitionConfigurator $definition): void
    {
        $definition->rootNode()
            ->children()
            ->arrayNode('sign_in')
            ->addDefaultsIfNotSet()
            ->info('The sign-in form of the docs page. Without a path the page only takes a pasted bearer token.')
            ->children()
            ->scalarNode('path')->defaultNull()->info('URL that answers a JSON POST of the credentials with a token, e.g. /api/login_check.')->end()
            ->scalarNode('renew_path')->defaultNull()->info('URL that answers a POST carrying the current bearer token with a new token. Null: sessions are not renewed.')->end()
            ->scalarNode('username_field')->defaultValue('username')->cannotBeEmpty()->end()
            ->scalarNode('password_field')->defaultValue('password')->cannotBeEmpty()->end()
            ->scalarNode('token_field')->defaultValue('token')->cannotBeEmpty()->info('Field of both responses that holds the token.')->end()
            ->arrayNode('test_login')
            ->addDefaultsIfNotSet()
            ->info('Signs the page in by itself. Printed into the HTML: never set it where strangers can open the page.')
            ->children()
            ->scalarNode('username')->defaultNull()->end()
            ->scalarNode('password')->defaultNull()->end()
            ->end()
            ->end()
            ->end()
            ->end()
            ->arrayNode('changes')
            ->addDefaultsIfNotSet()
            ->info('The New, Updated and Deprecated markers, see the better-api-doc:changes command.')
            ->children()
            ->scalarNode('file')->defaultValue('%kernel.project_dir%/var/better-api-doc/changes.json')->cannotBeEmpty()->end()
            ->scalarNode('oasdiff')->defaultNull()->info('Path of the oasdiff binary. Null: the one in PATH, or a pinned release downloaded on first use.')->end()
            ->end()
            ->end()
            ->end();
    }

    #[\Override]
    public function prependExtension(ContainerConfigurator $container, ContainerBuilder $builder): void
    {
        $builder->prependExtensionConfig('twig', ['paths' => [\dirname(__DIR__) . '/templates/nelmio' => 'NelmioApiDoc']]);
        $builder->prependExtensionConfig('nelmio_api_doc', ['html_config' => ['swagger_ui_config' => [
            'layout' => 'BaseLayout',
            'docExpansion' => 'none',
            'filter' => true,
            'deepLinking' => true,
            'defaultModelsExpandDepth' => 0,
        ]]]);
    }

    /**
     * @param array{
     *     sign_in: array{path: string|null, renew_path: string|null, username_field: string, password_field: string, token_field: string, test_login: array{username: string|null, password: string|null}},
     *     changes: array{file: string, oasdiff: string|null},
     * } $config
     */
    #[\Override]
    public function loadExtension(array $config, ContainerConfigurator $container, ContainerBuilder $builder): void
    {
        $services = $container->services();

        $services->set(BetterApiDocExtension::class)
            ->args([$config['sign_in'], $config['changes']['file']])
            ->tag('twig.extension');

        // Not willBeAvailable(): the command must also work when symfony/process is only a dev dependency.
        if (!class_exists(Process::class)) {
            return;
        }

        $services->set(BaseSpecDumper::class)
            ->args(['%kernel.project_dir%']);

        $services->set(Oasdiff::class)
            ->args([$config['changes']['oasdiff'], '%kernel.project_dir%/var/better-api-doc']);

        $services->set(ChangeSummary::class);

        $services->set(ChangesCommand::class)
            ->args([
                service('nelmio_api_doc.render_docs'),
                service(BaseSpecDumper::class),
                service(Oasdiff::class),
                service(ChangeSummary::class),
                service('filesystem'),
                $config['changes']['file'],
            ])
            ->tag('console.command');
    }
}
