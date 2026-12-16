<?php

declare(strict_types=1);

namespace JaWitold\BetterApiDocBundle\Tests\App\Controller;

use JaWitold\BetterApiDocBundle\Tests\App\Model\Author;
use JaWitold\BetterApiDocBundle\Tests\App\Model\Book;
use JaWitold\BetterApiDocBundle\Tests\App\Model\BookFormat;
use JaWitold\BetterApiDocBundle\Tests\App\Model\BookInput;
use Nelmio\ApiDocBundle\Attribute\Model;
use OpenApi\Attributes as OA;
use Symfony\Bundle\FrameworkBundle\Controller\AbstractController;
use Symfony\Component\HttpFoundation\JsonResponse;
use Symfony\Component\HttpKernel\Attribute\MapRequestPayload;
use Symfony\Component\Routing\Attribute\Route;

#[OA\Tag(name: 'Books')]
class BookController extends AbstractController
{
    #[OA\Get(summary: 'List books')]
    #[OA\Parameter(name: 'format', in: 'query', description: 'Only books in this format', schema: new OA\Schema(type: 'string', enum: BookFormat::class))]
    #[OA\Parameter(name: 'page', in: 'query', schema: new OA\Schema(type: 'integer', default: 1, minimum: 1))]
    #[OA\Response(response: 200, description: 'Books, newest first', content: new OA\JsonContent(type: 'array', items: new OA\Items(ref: new Model(type: Book::class))))]
    #[Route('/v1/books', name: 'book_list', methods: ['GET'])]
    public function list(): JsonResponse
    {
        return $this->json($this->books());
    }

    #[OA\Post(summary: 'Add a book')]
    #[OA\Response(response: 201, description: 'The new book', content: new Model(type: Book::class))]
    #[OA\Response(response: 422, description: 'The book is not valid')]
    #[Route('/v1/books', name: 'book_create', methods: ['POST'])]
    public function create(#[MapRequestPayload] BookInput $input): JsonResponse
    {
        return $this->json(new Book(4, $input->title, new Author($input->authorId, 'Ursula K. Le Guin'), $input->priceInCents, $input->format, null, $input->tags), 201);
    }

    #[OA\Get(summary: 'Get a book')]
    #[OA\Response(response: 200, description: 'The book', content: new Model(type: Book::class))]
    #[OA\Response(response: 404, description: 'No such book')]
    #[Route('/v1/books/{id}', name: 'book_get', requirements: ['id' => '\d+'], methods: ['GET'])]
    public function get(int $id): JsonResponse
    {
        $book = $this->books()[$id - 1] ?? null;

        return null === $book ? $this->json(['message' => 'No such book.'], 404) : $this->json($book);
    }

    #[OA\Put(summary: 'Update a book')]
    #[OA\Response(response: 200, description: 'The updated book', content: new Model(type: Book::class))]
    #[Route('/v1/books/{id}', name: 'book_update', requirements: ['id' => '\d+'], methods: ['PUT'])]
    public function update(int $id, #[MapRequestPayload] BookInput $input): JsonResponse
    {
        return $this->json(new Book($id, $input->title, new Author($input->authorId, 'Ursula K. Le Guin'), $input->priceInCents, $input->format, null, $input->tags));
    }

    #[OA\Delete(summary: 'Remove a book')]
    #[OA\Response(response: 204, description: 'Removed')]
    #[Route('/v1/books/{id}', name: 'book_delete', requirements: ['id' => '\d+'], methods: ['DELETE'])]
    public function delete(int $id): JsonResponse
    {
        return new JsonResponse(null, 204);
    }

    #[OA\Get(summary: 'Find similar books')]
    #[OA\Response(response: 200, description: 'Books readers also bought', content: new OA\JsonContent(type: 'array', items: new OA\Items(ref: new Model(type: Book::class))))]
    #[Route('/v1/books/{id}/recommendations', name: 'book_recommendations', requirements: ['id' => '\d+'], methods: ['GET'])]
    public function recommendations(int $id): JsonResponse
    {
        return $this->json(array_values(array_filter($this->books(), static fn (Book $book): bool => $id !== $book->id)));
    }

    #[OA\Get(summary: 'Search books', description: 'Use `GET /v1/books` with filters instead.', deprecated: true)]
    #[OA\Response(response: 200, description: 'Matching books', content: new OA\JsonContent(type: 'array', items: new OA\Items(ref: new Model(type: Book::class))))]
    #[Route('/v1/book-search', name: 'book_search', methods: ['GET'])]
    public function search(): JsonResponse
    {
        return $this->json($this->books());
    }

    /**
     * @return list<Book>
     */
    private function books(): array
    {
        return [
            new Book(1, 'The Left Hand of Darkness', new Author(1, 'Ursula K. Le Guin', 'https://www.ursulakleguin.com'), 1499, BookFormat::Paperback, new \DateTimeImmutable('1969-03-01'), ['sci-fi', 'classic']),
            new Book(2, 'Solaris', new Author(2, 'Stanisław Lem'), 1299, BookFormat::Ebook, new \DateTimeImmutable('1961-06-01'), ['sci-fi']),
            new Book(3, 'Kindred', new Author(3, 'Octavia E. Butler'), 1899, BookFormat::Hardcover, new \DateTimeImmutable('1979-06-01')),
        ];
    }
}
