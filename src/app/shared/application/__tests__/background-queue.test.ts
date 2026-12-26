import { makeBackgroundQueue } from '../background-queue';

const flush = () => new Promise((resolve) => setImmediate(resolve));

const setup = () => {
  const idle: (() => void)[] = [];
  const done: string[] = [];
  const task = (name: string) => async () => void done.push(name);
  /** La app queda libre: se atiende un turno. */
  const free = async () => {
    idle.shift()?.();
    await flush();
  };
  return { queue: makeBackgroundQueue((run) => void idle.push(run)), idle, done, task, free };
};

it('espera a que la app esté libre y va de una en una, en orden', async () => {
  const { queue, idle, done, task, free } = setup();
  queue('a', task('a'));
  queue('b', task('b'));
  expect([done, idle.length]).toEqual([[], 1]);
  await free();
  expect([done, idle.length]).toEqual([['a'], 1]);
  await free();
  expect([done, idle.length]).toEqual([['a', 'b'], 0]);
});

it('pedir lo mismo varias veces lo hace una vez, con lo último', async () => {
  const { queue, done, task, free } = setup();
  queue('widget', task('viejo'));
  queue('widget', task('nuevo'));
  await free();
  await free();
  expect(done).toEqual(['nuevo']);
});

it('lo cancelado no se hace, y cancelar tarde no quita lo que se pidió después', async () => {
  const { queue, done, task, free } = setup();
  const cancel = queue('a', task('a'));
  queue('a', task('a2'));
  cancel();
  queue('b', task('b'))();
  await free();
  await free();
  expect(done).toEqual(['a2']);
});

it('si una falla, sigue con la siguiente', async () => {
  const { queue, done, task, free } = setup();
  queue('mal', async () => {
    throw new Error('falla');
  });
  queue('b', task('b'));
  await free();
  await free();
  expect(done).toEqual(['b']);
  queue('c', task('c'));
  await free();
  expect(done).toEqual(['b', 'c']);
});
