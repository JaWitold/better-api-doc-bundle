<?php

declare(strict_types=1);

namespace JaWitold\BetterApiDocBundle\Tests\App\Model;

class Order
{
    /**
     * @param list<OrderLine> $lines
     */
    public function __construct(
        public readonly int $id,
        public readonly string $status,
        public readonly array $lines,
        public readonly int $totalInCents,
    ) {}
}
