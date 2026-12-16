<?php

declare(strict_types=1);

namespace JaWitold\BetterApiDocBundle\Tests\App\Model;

class Author
{
    public function __construct(
        public readonly int $id,
        public readonly string $name,
        public readonly string|null $website = null,
    ) {}
}
