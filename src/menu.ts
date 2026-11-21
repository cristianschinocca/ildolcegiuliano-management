export type MenuItem = { name: string; description: string; price: string; note?: string; image?: string }
export type Category = { id: string; name: string; italian: string; description: string; items: MenuItem[] }
export const categories: Category[] = [
  { id: 'heladeria', name: 'Heladería', italian: 'Gelato', description: 'Sabores para disfrutar a cualquier hora.', items: [
    { name: 'Cucurucho', description: 'Dos sabores de helado a elección.', price: '$ 4.500' },
    { name: 'Vasito', description: 'Una porción de helado con tus sabores favoritos.', price: '$ 4.500', image: 'https://images.unsplash.com/photo-1488900128323-21503983a07e?w=400&q=75' },
    { name: 'Copa de helado', description: 'Tres sabores de helado servidos en copa.', price: '$ 6.800', image: 'https://images.unsplash.com/photo-1563805042-7684c019e1cb?w=400&q=75' },
    { name: 'Affogato', description: 'Helado de crema acompañado de espresso.', price: '$ 6.200' },
  ]},
  { id: 'cafeteria', name: 'Cafetería', italian: 'Il caffè', description: 'El ritual de todos los días, hecho con tiempo.', items: [
    { name: 'Espresso', description: 'Intenso, aromático y recién extraído.', price: '$ 2.800', image: 'https://images.unsplash.com/photo-1509042239860-f550ce710b93?w=400&q=75' },
    { name: 'Cappuccino', description: 'Espresso, leche vaporizada y espuma suave.', price: '$ 3.800', note: 'Un clásico', image: 'https://images.unsplash.com/photo-1534778101976-62847782c213?w=400&q=75' },
    { name: 'Caffè latte', description: 'Doble espresso con abundante leche cremosa.', price: '$ 3.900' },
    { name: 'Cortado', description: 'Nuestro espresso con un toque de leche.', price: '$ 3.200' },
    { name: 'Moka', description: 'Café, chocolate y leche vaporizada.', price: '$ 4.200' },
    { name: 'Té en hebras', description: 'Consultá nuestras variedades disponibles.', price: '$ 3.400' },
  ]},
  { id: 'pasteleria', name: 'Pastelería', italian: 'Dolci', description: 'Un pequeño gusto para acompañar el café.', items: [
    { name: 'Medialunas de manteca', description: 'Doradas y recién horneadas.', price: '$ 3.200', image: 'https://images.unsplash.com/photo-1555507036-ab1f4038808a?w=400&q=75' },
    { name: 'Tiramisú', description: 'Mascarpone, café y cacao amargo.', price: '$ 6.800', note: 'De la casa', image: 'https://images.unsplash.com/photo-1571877227200-a0d98ea607e9?w=400&q=75' },
    { name: 'Torta de ricota', description: 'Masa tierna, ricota y perfume de limón.', price: '$ 6.200' },
    { name: 'Cannoli', description: 'Masa crocante rellena de crema de ricota.', price: '$ 5.800' },
  ]},
  { id: 'sandwiches', name: 'Sándwiches', italian: 'La cucina', description: 'Sabores sencillos para quedarse un rato más.', items: [
    { name: 'Focaccia caprese', description: 'Tomate, mozzarella, albahaca y aceite de oliva.', price: '$ 9.800' },
    { name: 'Tostón de campo', description: 'Jamón cocido, queso y pan de masa madre.', price: '$ 8.900' },
    { name: 'Sándwich de jamón y queso', description: 'Jamón cocido y queso en pan tostado.', price: '$ 8.500' },
    { name: 'Sándwich caprese', description: 'Mozzarella, tomate y albahaca en pan de campo.', price: '$ 9.800' },
  ]},
  { id: 'bebidas', name: 'Bebidas', italian: 'Da bere', description: 'Para refrescar cualquier momento.', items: [
    { name: 'Limonada de la casa', description: 'Limón fresco, menta y un toque de jengibre.', price: '$ 4.800' },
    { name: 'Jugo de naranja', description: 'Exprimido al momento.', price: '$ 4.500' },
    { name: 'Agua mineral', description: 'Con o sin gas.', price: '$ 2.800' },
  ]},
  { id: 'cocteles', name: 'Cócteles', italian: 'Aperitivo', description: 'Una pausa italiana al final del día.', items: [
    { name: 'Aperol Spritz', description: 'Aperol, espumante, soda y naranja.', price: '$ 8.500' },
    { name: 'Negroni', description: 'Gin, vermut rosso y bitter italiano.', price: '$ 9.200' },
    { name: 'Americano', description: 'Bitter, vermut rosso y soda.', price: '$ 8.200' },
  ]},
]
