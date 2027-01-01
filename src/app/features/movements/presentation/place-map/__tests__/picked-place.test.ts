import { parseMapMessage } from '../picked-place';

const place = (over: object) => parseMapMessage(JSON.stringify({ type: 'place', name: 'Metro', street: 'Avenida Larco', lat: -12.12, lng: -77.03, ...over }));

it('acepta lo que manda el mapa y limpia los textos', () => {
  expect(place({ name: `  La \n Lucha ${'x'.repeat(200)}` })).toMatchObject({ type: 'place', place: { street: 'Avenida Larco', at: { lat: -12.12, lng: -77.03 } } });
  const message = place({ name: `  La \n Lucha ${'x'.repeat(200)}` });
  expect(message?.type === 'place' && [message.place.name.slice(0, 8), message.place.name.length]).toEqual(['La Lucha', 80]);
  expect(place({ name: null, street: 7 })).toMatchObject({ place: { name: '', street: '' } });
  expect(parseMapMessage('{"type":"ready"}')).toEqual({ type: 'ready' });
});

it('ignora lo que no se entiende', () => {
  for (const data of ['', 'null', '[]', '{"type":"otro"}']) expect(parseMapMessage(data)).toBeNull();
  for (const bad of [{ lat: '1' }, { lat: 91 }, { lng: -181 }, { lat: null }]) expect(place(bad)).toBeNull();
});
