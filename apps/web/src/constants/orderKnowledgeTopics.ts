export type OrderKnowledgeSuggestion = {
  id: string;
  title: string;
  description: string;
  categories: string[];
  questions: string[];
  keywords: string[];
  answer: string;
};

export const orderKnowledgeSuggestions: OrderKnowledgeSuggestion[] = [
  {
    id: 'how-to-order',
    title: 'Como fazer um pedido',
    description: 'Explique o passo a passo e o que o cliente precisa enviar.',
    categories: ['Pedidos'],
    questions: ['Como faço um pedido?', 'Como encomendar?', 'Posso pedir pelo WhatsApp?'],
    keywords: ['pedido', 'encomenda', 'comprar', 'whatsapp'],
    answer:
      'Para fazer um pedido, envie os itens desejados, informe se prefere entrega ou retirada e o horário. A IA organiza o resumo; um atendente confirma disponibilidade, valores e prazo.',
  },
  {
    id: 'pickup-hours',
    title: 'Horário de retirada',
    description: 'Dias, horários, endereço e regras para buscar o pedido.',
    categories: ['Pedidos', 'Entrega'],
    questions: [
      'Que horas posso retirar?',
      'Qual o horário de retirada?',
      'Posso buscar hoje?',
      'Vocês abrem no sábado?',
    ],
    keywords: ['retirada', 'horário', 'buscar', 'loja', 'funcionamento'],
    answer: '',
  },
  {
    id: 'availability',
    title: 'Disponibilidade de produtos',
    description: 'Como a equipe confirma o estoque e o que a IA pode dizer.',
    categories: ['Pedidos'],
    questions: ['Vocês têm esse produto?', 'Tem em estoque?', 'Quando chega?'],
    keywords: ['disponibilidade', 'estoque', 'produto', 'tem'],
    answer:
      'A disponibilidade dos produtos é confirmada pela equipe no momento do pedido. A IA não confirma estoque em tempo real.',
  },
  {
    id: 'delivery',
    title: 'Entrega: área, taxa e prazos',
    description: 'Áreas atendidas, taxa, prazo e condições da entrega.',
    categories: ['Pedidos', 'Entrega'],
    questions: [
      'Vocês entregam?',
      'Qual a taxa de entrega?',
      'Quanto tempo demora?',
      'Entregam no meu bairro?',
    ],
    keywords: ['entrega', 'taxa', 'prazo', 'frete', 'bairro'],
    answer: '',
  },
  {
    id: 'payment',
    title: 'Formas de pagamento',
    description: 'Pix, dinheiro, cartão e quando o pagamento é feito.',
    categories: ['Pedidos'],
    questions: ['Quais as formas de pagamento?', 'Posso pagar no cartão?', 'Aceita Pix?'],
    keywords: ['pagamento', 'pix', 'cartão', 'dinheiro'],
    answer: '',
  },
  {
    id: 'changes',
    title: 'Alteração ou cancelamento',
    description: 'Como o cliente altera ou cancela um pedido.',
    categories: ['Pedidos'],
    questions: ['Posso cancelar o pedido?', 'Como altero meu pedido?', 'Posso mudar o endereço?'],
    keywords: ['cancelar', 'alterar', 'mudar', 'pedido'],
    answer:
      'Antes da confirmação do atendente, o pedido pode ser alterado ou cancelado. Depois da confirmação, fale com a equipe para verificar a possibilidade.',
  },
];
