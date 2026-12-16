<?php

declare(strict_types=1);

namespace JaWitold\BetterApiDocBundle\Tests\Changes;

use JaWitold\BetterApiDocBundle\Changes\ChangeSummary;
use PHPUnit\Framework\Attributes\CoversClass;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\TestCase;

#[CoversClass(ChangeSummary::class)]
class ChangeSummaryTest extends TestCase
{
    /**
     * @param list<array<string, mixed>> $changelog
     * @param array<string, array{type: string, changes: list<string>}> $expected
     */
    #[DataProvider('changelogs')]
    public function testSummarizesPerOperation(array $changelog, array $expected): void
    {
        $generatedAt = new \DateTimeImmutable('2026-01-08T12:00:00Z');
        $since = new \DateTimeImmutable('2026-01-01T12:00:00Z');

        static::assertSame(
            ['generatedAt' => '2026-01-08T12:00:00+00:00', 'since' => '2026-01-01T12:00:00+00:00', 'operations' => $expected],
            (new ChangeSummary())->summarize($changelog, $generatedAt, $since),
        );
    }

    /**
     * @return iterable<string, array{list<array<string, mixed>>, array<string, array{type: string, changes: list<string>}>}>
     */
    public static function changelogs(): iterable
    {
        yield 'nothing changed' => [[], []];

        yield 'new endpoint' => [[self::change('endpoint-added', 'endpoint added')], ['GET /books' => ['type' => 'new', 'changes' => []]]];

        yield 'new wins over deprecated' => [
            [self::change('endpoint-deprecated', 'endpoint deprecated'), self::change('endpoint-added', 'endpoint added')],
            ['GET /books' => ['type' => 'new', 'changes' => []]],
        ];

        yield 'deprecated keeps its other changes' => [
            [self::change('endpoint-deprecated', 'endpoint deprecated'), self::change('new-optional-request-parameter', 'added `page`')],
            ['GET /books' => ['type' => 'deprecated', 'changes' => ['added `page`']]],
        ];

        yield 'changes are short, sorted and unique' => [
            [self::change('b', 'b `#/components/schemas/Book`'), self::change('a', 'a'), self::change('a', 'a')],
            ['GET /books' => ['type' => 'updated', 'changes' => ['a', 'b `Book`']]],
        ];

        yield 'removed endpoints and changes without an endpoint have no row to mark' => [
            [self::change('api-removed-without-deprecation', 'api removed'), self::change('api-path-removed-before-sunset', 'api path removed'), ['id' => 'api-schema-removed', 'text' => 'removed the schema']],
            [],
        ];

        yield 'one entry per operation, sorted' => [
            [self::change('a', 'a', 'POST'), self::change('b', 'b')],
            ['GET /books' => ['type' => 'updated', 'changes' => ['b']], 'POST /books' => ['type' => 'updated', 'changes' => ['a']]],
        ];
    }

    public function testKeepsUnknownStart(): void
    {
        static::assertNull((new ChangeSummary())->summarize([], new \DateTimeImmutable(), null)['since']);
    }

    /**
     * @return array<string, mixed>
     */
    private static function change(string $id, string $text, string $operation = 'GET'): array
    {
        return ['id' => $id, 'text' => $text, 'level' => 1, 'operation' => $operation, 'path' => '/books'];
    }
}
