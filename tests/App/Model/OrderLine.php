<?php

declare(strict_types=1);

namespace JaWitold\BetterApiDocBundle\Tests\App\Model;

class OrderLine
{
    public function __construct(
        public readonly int $bookId,
        public readonly int $quantity,
    ) {}
}
