/**
 * The 30 hand-built rooms. Geometry is authored here; each room's hidden target is calibrated by
 * `npm run calibrate` (tools/calibrate.ts) into targets.json and checked by `npm run verify`:
 * open floor, no line of sight from the room centre, and reachable from a fair share of the floor.
 */
import { C, R, W, type RoomShape } from './geometry';
import targets from './targets.json';

export interface RoomDef extends RoomShape {
  code: string;
  name: string;
}

export interface Room extends RoomDef {
  index: number;
  target: { x: number; y: number };
}

const room = (code: string, name: string, solids: (ReturnType<typeof R> | ReturnType<typeof C>)[]): RoomDef => ({
  code,
  name,
  polys: solids.filter((s): s is ReturnType<typeof R> => Array.isArray(s)),
  circles: solids.filter((s): s is ReturnType<typeof C> => !Array.isArray(s)),
});

export const ROOM_DEFS: RoomDef[] = [
  room('01', 'Blind Corner', [W(400, 0, 400, 240), W(400, 240, 520, 240), R(110, 380, 80, 70), W(220, 430, 220, 600), W(0, 170, 150, 170)]),
  room('02', 'The Atrium', [W(490, 470, 600, 470), W(490, 470, 490, 535), C(200, 200, 42), C(400, 200, 42), C(200, 400, 42), C(400, 400, 42), W(490, 300, 600, 300)]),
  room('03', 'Split Corridor', [W(0, 200, 250, 200), W(350, 200, 600, 200), W(0, 400, 250, 400), W(350, 400, 600, 400), W(300, 0, 300, 110)]),
  room('04', 'Pillar Vault', [W(0, 515, 100, 515), R(120, 150, 55, 55), R(272, 150, 55, 55), R(425, 150, 55, 55), R(120, 395, 55, 55), R(272, 395, 55, 55), R(425, 395, 55, 55)]),
  room('05', 'The Bend', [W(200, 0, 200, 400), W(200, 400, 460, 400), R(380, 110, 80, 80), C(480, 500, 38)]),
  room('06', 'Twin Halls', [W(300, 0, 300, 240), W(300, 360, 300, 600), W(70, 300, 220, 300), W(380, 300, 530, 300), R(400, 140, 50, 50)]),
  room('07', 'Pinwheel', [R(110, 100, 50, 50), R(440, 450, 50, 50), C(470, 130, 30), W(0, 260, 220, 260), W(380, 340, 600, 340), W(260, 380, 260, 600), W(340, 0, 340, 220)]),
  room('08', 'Diagonal Rift', [W(80, 120, 260, 300), W(340, 300, 520, 480), W(420, 80, 520, 180), W(80, 480, 180, 380), C(300, 300, 30)]),
  room('09', 'Offset Columns', [R(150, 60, 40, 200), R(150, 340, 40, 200), R(410, 60, 40, 200), R(410, 340, 40, 200), R(280, 250, 40, 100)]),
  room('10', 'The Keyhole', [W(150, 150, 450, 150), W(150, 150, 150, 450), W(150, 450, 450, 450), W(450, 150, 450, 265), W(450, 335, 450, 450)]),
  room('11', 'Serpentine', [W(0, 150, 450, 150), W(150, 300, 600, 300), W(0, 450, 450, 450)]),
  room('12', 'Reading Room', [R(100, 100, 140, 30), R(360, 100, 140, 30), R(100, 470, 140, 30), R(360, 470, 140, 30), R(230, 250, 140, 100)]),
  room('13', 'The Fork', [W(60, 470, 200, 470), W(400, 470, 540, 470), W(300, 600, 300, 330), W(300, 330, 130, 160), W(300, 330, 470, 160), R(270, 40, 60, 60)]),
  room('14', 'Bunker Row', [R(60, 250, 110, 100), R(245, 250, 110, 100), R(430, 250, 110, 100), W(300, 0, 300, 120)]),
  room('15', 'Ring Hall', [C(300, 300, 90), C(110, 110, 30), C(490, 490, 30), W(470, 60, 560, 150)]),
  room('16', 'The Comb', [W(100, 0, 100, 380), W(220, 220, 220, 600), W(340, 0, 340, 380), W(460, 220, 460, 600)]),
  room('17', 'Lantern', [W(30, 510, 140, 510), W(460, 90, 570, 90), C(150, 300, 50), C(450, 300, 50), C(300, 150, 50), C(300, 450, 50), R(285, 285, 30, 30)]),
  room('18', 'Dogleg', [W(0, 380, 380, 380), W(380, 380, 380, 120), W(220, 0, 220, 250), R(470, 440, 60, 60)]),
  room('19', 'Gallery', [W(60, 200, 250, 200), W(350, 200, 540, 200), W(60, 400, 540, 400), W(450, 400, 450, 560), C(150, 500, 30)]),
  room('20', 'Chevron', [W(100, 150, 300, 300), W(300, 300, 500, 150), W(150, 470, 300, 380), W(300, 380, 450, 470), R(40, 40, 50, 50)]),
  room('21', 'Cloister', [W(170, 120, 430, 120), W(170, 480, 430, 480), W(120, 170, 120, 430), W(480, 170, 480, 430), C(300, 300, 40)]),
  room('22', 'Scatter Field', [W(520, 490, 520, 600), W(0, 90, 100, 90), C(130, 180, 26), C(430, 170, 30), C(170, 420, 28), C(350, 450, 24), C(480, 360, 26)]),
  room('23', 'Switchback', [W(0, 120, 450, 180), W(150, 300, 600, 240), W(0, 420, 450, 480)]),
  room('24', 'Twin Towers', [R(120, 120, 120, 160), R(360, 320, 120, 160), W(0, 450, 200, 450), W(400, 150, 600, 150)]),
  room('25', 'Baffle', [W(130, 70, 300, 230), W(300, 230, 470, 70), W(130, 530, 300, 370), W(300, 370, 470, 530), W(0, 300, 110, 300), W(490, 300, 600, 300), C(300, 300, 24)]),
  room('26', 'Trench', [W(0, 260, 480, 260), W(120, 340, 600, 340), R(60, 440, 60, 60), R(480, 80, 60, 60)]),
  room('27', 'Hourglass', [W(60, 60, 270, 270), W(540, 60, 330, 270), W(60, 540, 270, 330), W(540, 540, 330, 330), C(300, 120, 30)]),
  room('28', 'Stacks', [R(80, 80, 60, 180), R(200, 80, 60, 180), R(340, 340, 60, 180), R(460, 340, 60, 180), R(400, 90, 120, 40)]),
  room('29', 'Echo Chamber', [C(300, 300, 130), W(0, 300, 120, 300), W(480, 300, 600, 300), W(300, 0, 300, 120)]),
  room('30', 'Labyrinth Mouth', [W(100, 100, 500, 100), W(500, 100, 500, 400), W(100, 200, 400, 200), W(100, 200, 100, 500), W(200, 300, 200, 500), W(300, 300, 500, 300)]),
];

const T = targets as Record<string, { x: number; y: number }>;

export const ROOMS: Room[] = ROOM_DEFS.map((d, index) => ({ ...d, index, target: T[d.code] ?? { x: 300, y: 300 } }));

export const roomLabel = (r: Room) => `${r.code} // ${r.name.toUpperCase()}`;
