export const SIZE = 7
export const STARTS = [8, 40, 12, 36]
export const COLORS = ['#cd4f45', '#268a74', '#546db1', '#b47a29']
const rows = [
  'w.c~c.w',
  '.W.B.W.',
  'ic.~.ci',
  'w.D~D.w',
  'ic.~.ci',
  '.W.B.W.',
  'w.c~c.w',
]
const names = { w: 'wood', c: 'candy', i: 'ice', '~': 'river', '.': 'snow', B: 'bridge', W: 'workshop', D: 'depot' }
export const board = rows.join('').split('').map((s, id) => ({ id, x: id % SIZE, z: Math.floor(id / SIZE), kind: names[s] }))
export const tileName = id => String.fromCharCode(65 + id % SIZE) + (1 + Math.floor(id / SIZE))
export const distance = (a, b) => Math.abs(a % SIZE - b % SIZE) + Math.abs(Math.floor(a / SIZE) - Math.floor(b / SIZE))
export const labels = { snow:'Open snow', river:'Frozen river', bridge:'Wooden bridge', depot:'Delivery post', workshop:'Toy workshop', wood:'Pine forest', candy:'Candy grove', ice:'Ice crystals', beacon:'Weather beacon' }
