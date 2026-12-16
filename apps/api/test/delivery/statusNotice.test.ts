import { describe, expect, it } from 'vitest';
import { deliveryNotices, renderDeliveryMessage } from '../../src/delivery/statusNotice.js';

describe('notificações de entrega', () => {
  it('renderiza entregador, veículo e placa para o cliente', () => {
    const notices = deliveryNotices(
      {
        deliveryCustomerNotifyInTransit: true,
        deliveryInTransitMessage: '{{entregador}} · {{veiculo}} · {{placa}}',
      },
      'in_transit',
      {
        externalId: 'del_1',
        courierName: 'João',
        courierVehicle: 'Toyota Prius prata',
        courierPlate: 'ABC1D23',
      },
      'chat-1',
      '/#deliveries',
    );
    expect(notices?.customerMessage).toBe('João · Toyota Prius prata · ABC1D23');
    expect(notices?.chatId).toBe('chat-1');
  });

  it('separa notificação da equipe e do cliente', () => {
    const notices = deliveryNotices(
      {
        deliveryNotifyPickup: true,
        deliveryCustomerNotifyPickup: false,
        deliveryPickupMessage: 'oi',
      },
      'pickup',
      { courierName: 'João', courierVehicle: 'Toyota Prius' },
      'chat-1',
      '/#deliveries',
    );
    expect(notices?.customerMessage).toBeNull();
    expect(notices?.team?.body).toContain('João');
    expect(notices?.team?.url).toBe('/#deliveries');
    expect(notices?.team?.link).toBe('/#deliveries');
    const none = deliveryNotices(
      { deliveryNotifyPickup: false, deliveryCustomerNotifyPickup: false },
      'pickup',
      {},
      'chat-1',
      '/#deliveries',
    );
    expect(none).toBeNull();
    expect(renderDeliveryMessage('Olá {{cliente}}', { customerName: 'Ana' })).toBe('Olá Ana');
  });
});
