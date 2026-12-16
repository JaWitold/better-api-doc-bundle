<?php

declare(strict_types=1);

namespace JaWitold\BetterApiDocBundle\Tests\App\Controller;

use JaWitold\BetterApiDocBundle\Tests\App\Model\Order;
use JaWitold\BetterApiDocBundle\Tests\App\Model\OrderInput;
use JaWitold\BetterApiDocBundle\Tests\App\Model\OrderLine;
use Nelmio\ApiDocBundle\Attribute\Model;
use OpenApi\Attributes as OA;
use Symfony\Bundle\FrameworkBundle\Controller\AbstractController;
use Symfony\Component\HttpFoundation\JsonResponse;
use Symfony\Component\HttpKernel\Attribute\MapRequestPayload;
use Symfony\Component\Routing\Attribute\Route;

#[OA\Tag(name: 'Orders')]
class OrderController extends AbstractController
{
    #[OA\Post(summary: 'Place an order')]
    #[OA\Response(response: 201, description: 'The new order', content: new Model(type: Order::class))]
    #[Route('/v1/orders', name: 'order_create', methods: ['POST'])]
    public function create(#[MapRequestPayload] OrderInput $input): JsonResponse
    {
        return $this->json(new Order(17, 'new', $input->lines, 2798), 201);
    }

    #[OA\Get(summary: 'Get an order')]
    #[OA\Response(response: 200, description: 'The order', content: new Model(type: Order::class))]
    #[Route('/v1/orders/{id}', name: 'order_get', requirements: ['id' => '\d+'], methods: ['GET'])]
    public function get(int $id): JsonResponse
    {
        return $this->json(new Order($id, 'shipped', [new OrderLine(1, 1), new OrderLine(2, 1)], 2798));
    }

    #[OA\Patch(summary: 'Cancel an order')]
    #[OA\Response(response: 200, description: 'The cancelled order', content: new Model(type: Order::class))]
    #[Route('/v1/orders/{id}/cancel', name: 'order_cancel', requirements: ['id' => '\d+'], methods: ['PATCH'])]
    public function cancel(int $id): JsonResponse
    {
        return $this->json(new Order($id, 'cancelled', [new OrderLine(1, 1)], 1499));
    }
}
