// Scene logic for AgentPeasScene (Intelligent Agents ch1 "PEAS"): build a cleaning robot by sorting
// eight cards into Performance, Environment, Actuators and Sensors (tap a card, then a slot). A card
// put in the wrong slot bounces back with the reason. Once the robot is described it can be switched
// on: it then perceives only the square it stands on. No React.

export const SLOTS = ['P', 'E', 'A', 'S'];
export const SLOT_NAME = { P: 'Performance measure', E: 'Environment', A: 'Actuators', S: 'Sensors' };
export const CARDS = [
  { id: 'dirt-sensor', label: 'Dirt sensor', slot: 'S' },
  { id: 'bump-sensor', label: 'Bump sensor', slot: 'S' },
  { id: 'wheels', label: 'Wheels', slot: 'A' },
  { id: 'suction', label: 'Suction brush', slot: 'A' },
  { id: 'clean-pct', label: '% of floor cleaned', slot: 'P' },
  { id: 'battery', label: 'Battery used (less is better)', slot: 'P' },
  { id: 'room', label: 'Rooms, dust and dirt', slot: 'E' },
  { id: 'furniture', label: 'Furniture and walls', slot: 'E' },
];
const byId = Object.fromEntries(CARDS.map((c) => [c.id, c]));

const WHY = {
  'dirt-sensor': 'A dirt sensor tells the robot something: that\'s a SENSOR.',
  'bump-sensor': 'A bump sensor reports a collision to the robot: a SENSOR.',
  wheels: 'Wheels change the world by moving the robot: an ACTUATOR.',
  suction: 'The brush changes the world by removing dirt: an ACTUATOR.',
  'clean-pct': 'The robot never senses its own score: WE measure it from outside. That\'s the PERFORMANCE measure.',
  battery: 'Battery used is part of how we score the robot: a PERFORMANCE measure.',
  room: 'The rooms and their dirt are the world the robot lives in: ENVIRONMENT.',
  furniture: 'Furniture is part of the world the robot moves through: ENVIRONMENT, even though it bumps into it.',
};

const init = () => ({ placed: {}, selected: null, on: false });

function reduce(state, action) {
  switch (action.type) {
    case 'select': {
      if (!byId[action.card] || state.placed[action.card]) return { state };
      return { state: { ...state, selected: state.selected === action.card ? null : action.card } };
    }
    case 'place': {
      const card = action.card ?? state.selected;
      if (!card || !byId[card] || !SLOTS.includes(action.slot)) {
        return { state, reject: card ? undefined : { line: 'Pick a card first, then tap the slot it belongs in.', highlight: ['cards'] } };
      }
      if (byId[card].slot !== action.slot) {
        return { state: { ...state, selected: null }, reject: { line: `Not ${SLOT_NAME[action.slot]}. ${WHY[card]}`, highlight: [`slot-${byId[card].slot}`] } };
      }
      return { state: { ...state, placed: { ...state.placed, [card]: action.slot }, selected: null }, ok: true };
    }
    case 'switchOn': {
      const missing = CARDS.filter((c) => !state.placed[c.id]);
      if (missing.length) return { state, reject: { line: `The robot isn't fully described yet: ${missing.length} card${missing.length === 1 ? '' : 's'} still to place.`, highlight: ['cards'] } };
      return { state: { ...state, on: true } };
    }
    default:
      return { state };
  }
}

function derive(s) {
  const inSlot = (slot) => CARDS.filter((c) => s.placed[c.id] === slot).map((c) => c.id);
  return {
    sensors: inSlot('S'),
    actuators: inSlot('A'),
    sensorsOk: inSlot('S').length === 2,
    actuatorsOk: inSlot('A').length === 2,
    placedCount: Object.keys(s.placed).length,
    allPlaced: Object.keys(s.placed).length === CARDS.length,
  };
}

function narrate(action, prev, next) {
  if (action.type === 'place' && next.placedCount > prev.placedCount) {
    const card = CARDS.find((c) => next.placed[c.id] && !prev.placed[c.id]);
    return card ? `${card.label}: ${SLOT_NAME[next.placed[card.id]]}.` : null;
  }
  return null;
}

// Placed cards are the robot's description and stay; only a half-made pick is dropped.
const clearSelection = (s) => ({ ...s, selected: null });

export { init, clearSelection, reduce, derive, narrate };
