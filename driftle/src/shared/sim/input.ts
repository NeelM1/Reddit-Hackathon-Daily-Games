/**
 * Driver input state shared by the simulation, keyboard, touch pads and the bot driver.
 */
export type InputState = {
  up: boolean;
  down: boolean;
  left: boolean;
  right: boolean;
  brake: boolean;
};

export type InputKey = keyof InputState;

export const createInput = (): InputState => ({ up: false, down: false, left: false, right: false, brake: false });

export const releaseAll = (input: InputState): void => {
  input.up = input.down = input.left = input.right = input.brake = false;
};
