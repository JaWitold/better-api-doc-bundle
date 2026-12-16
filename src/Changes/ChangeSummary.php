<?php

declare(strict_types=1);

namespace JaWitold\BetterApiDocBundle\Changes;

class ChangeSummary
{
    private const ADDED = 'endpoint-added';
    private const DEPRECATED = 'endpoint-deprecated';

    /**
     * Removed endpoints are left out: the page has no row to mark.
     *
     * @param list<array<array-key, mixed>> $changelog entries of `oasdiff changelog --format json`
     *
     * @return array{generatedAt: string, since: string|null, operations: array<string, array{type: string, changes: list<string>}>}
     */
    public function summarize(array $changelog, \DateTimeInterface $generatedAt, \DateTimeInterface|null $since): array
    {
        $ids = [];
        $texts = [];

        foreach ($changelog as $change) {
            $id = $this->text($change, 'id');
            $path = $this->text($change, 'path');

            if ('' === $path || 1 === preg_match('/^api-(path-)?removed/', $id)) {
                continue;
            }

            $operation = $this->text($change, 'operation') . ' ' . $path;
            $ids[$operation][] = $id;
            $texts[$operation] ??= [];

            if (!in_array($id, [self::ADDED, self::DEPRECATED], true)) {
                $texts[$operation][] = str_replace('#/components/schemas/', '', $this->text($change, 'text'));
            }
        }

        $operations = [];
        ksort($ids);

        foreach ($ids as $operation => $operationIds) {
            $changes = array_values(array_unique($texts[$operation]));
            sort($changes);

            $operations[$operation] = [
                'type' => match (true) {
                    in_array(self::ADDED, $operationIds, true) => 'new',
                    in_array(self::DEPRECATED, $operationIds, true) => 'deprecated',
                    default => 'updated',
                },
                'changes' => $changes,
            ];
        }

        return [
            'generatedAt' => $generatedAt->format(\DateTimeInterface::ATOM),
            'since' => $since?->format(\DateTimeInterface::ATOM),
            'operations' => $operations,
        ];
    }

    /**
     * @param array<array-key, mixed> $change
     */
    private function text(array $change, string $key): string
    {
        $value = $change[$key] ?? null;

        return is_string($value) ? $value : '';
    }
}
