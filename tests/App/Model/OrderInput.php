<?php

declare(strict_types=1);

namespace JaWitold\BetterApiDocBundle\Tests\App\Model;

class OrderInput
{
    /**
     * @param list<OrderLine> $lines
     */
    public function __construct(
        public readonly array $lines,
        public readonly string|null $note = null,
    ) {}
}
