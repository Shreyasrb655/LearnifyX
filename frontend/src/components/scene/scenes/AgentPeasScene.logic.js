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
// Phase 4, the changed example: the same four slots for a self-driving taxi (config.agent 'taxi').
export const TAXI_CARDS = [
  { id: 'cameras', label: 'Cameras', slot: 'S' },
  { id: 'gps', label: 'GPS', slot: 'S' },
  { id: 'steering', label: 'Steering', slot: 'A' },
  { id: 'pedals', label: 'Brake and accelerator', slot: 'A' },
  { id: 'safe-arrival', label: 'Safe arrival on time', slot: 'P' },
  { id: 'rating', label: 'Passenger rating', slot: 'P' },
  { id: 'roads', label: 'Roads and traffic', slot: 'E' },
  { id: 'pedestrians', label: 'Pedestrians and weather', slot: 'E' },
];

const WHY = {
  'dirt-sensor': 'A dirt sensor tells the robot something: that\'s a SENSOR.',
  'bump-sensor': 'A bump sensor reports a collision to the robot: a SENSOR.',
  wheels: 'Wheels change the world by moving the robot: an ACTUATOR.',
  suction: 'The brush changes the world by removing dirt: an ACTUATOR.',
  'clean-pct': 'The robot never senses its own score: WE measure it from outside. That\'s the PERFORMANCE measure.',
  battery: 'Battery used is part of how we score the robot: a PERFORMANCE measure.',
  room: 'The rooms and their dirt are the world the robot lives in: ENVIRONMENT.',
  furniture: 'Furniture is part of the world the robot moves through: ENVIRONMENT, even though it bumps into it.',
  cameras: 'Cameras tell the taxi what is around it: a SENSOR.',
  gps: 'GPS tells the taxi where it is: a SENSOR.',
  steering: 'Steering changes where the taxi goes: an ACTUATOR.',
  pedals: 'Brake and accelerator change its speed: an ACTUATOR.',
  'safe-arrival': 'Arriving safely and on time is how WE judge the taxi: the PERFORMANCE measure.',
  rating: 'The passenger rates the trip afterwards to score the taxi; it does not steer by it: a PERFORMANCE measure.',
  roads: 'Roads and traffic are the world the taxi drives in: ENVIRONMENT.',
  pedestrians: 'Pedestrians and weather are part of the world it must cope with: ENVIRONMENT.',
};

export const AGENTS = { robot: CARDS, taxi: TAXI_CARDS };
export const cardsOf = (s) => AGENTS[s.agent] ?? CARDS;
const findCard = (s, id) => cardsOf(s).find((c) => c.id === id);

const init = (config = {}) => ({ agent: AGENTS[config.agent] ? config.agent : 'robot', placed: {}, selected: null, on: false });

function reduce(state, action) {
  switch (action.type) {
    case 'select': {
      if (!findCard(state, action.card) || state.placed[action.card]) return { state };
      return { state: { ...state, selected: state.selected === action.card ? null : action.card } };
    }
    case 'place': {
      const card = action.card ?? state.selected;
      const c = card && findCard(state, card);
      if (!c || !SLOTS.includes(action.slot)) {
        return { state, reject: card ? undefined : { line: 'Pick a card first, then tap the slot it belongs in.', highlight: ['cards'] } };
      }
      if (c.slot !== action.slot) {
        return { state: { ...state, selected: null }, reject: { line: `Not ${SLOT_NAME[action.slot]}. ${WHY[card]}`, highlight: [`slot-${c.slot}`] } };
      }
      return { state: { ...state, placed: { ...state.placed, [card]: action.slot }, selected: null }, ok: true };
    }
    case 'switchOn': {
      if (state.agent !== 'robot') return { state };
      const missing = CARDS.filter((c) => !state.placed[c.id]);
      if (missing.length) return { state, reject: { line: `The robot isn't fully described yet: ${missing.length} card${missing.length === 1 ? '' : 's'} still to place.`, highlight: ['cards'] } };
      return { state: { ...state, on: true } };
    }
    default:
      return { state };
  }
}

function derive(s) {
  const cards = cardsOf(s);
  const inSlot = (slot) => cards.filter((c) => s.placed[c.id] === slot).map((c) => c.id);
  return {
    cards,
    performance: inSlot('P'),
    environment: inSlot('E'),
    sensors: inSlot('S'),
    actuators: inSlot('A'),
    sensorsOk: inSlot('S').length === 2,
    actuatorsOk: inSlot('A').length === 2,
    placedCount: Object.keys(s.placed).length,
    allPlaced: Object.keys(s.placed).length === cards.length,
  };
}

function narrate(action, prev, next) {
  if (action.type === 'place' && next.placedCount > prev.placedCount) {
    const card = next.cards.find((c) => next.placed[c.id] && !prev.placed[c.id]);
    return card ? `${card.label}: ${SLOT_NAME[next.placed[card.id]]}.` : null;
  }
  return null;
}

// Placed cards are the robot's description and stay; only a half-made pick is dropped.
const clearSelection = (s) => ({ ...s, selected: null });

export { init, clearSelection, reduce, derive, narrate };
