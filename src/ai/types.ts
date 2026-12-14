import {
  BotDifficulty,
  BotLevel,
  DiscardAction,
  DrawAction,
  GameState,
  Player,
} from '../engine';

export interface BotDecisionMeta {
  thought?: string;
  planName?: string;
}

export interface CekiBotAI {
  readonly difficulty: BotDifficulty;
  readonly level: BotLevel;
  readonly label: string;
  lastThought?: string;
  decideDraw(state: GameState, bot: Player): DrawAction;
  decideDiscard(state: GameState, bot: Player): DiscardAction;
}

/** Alias matching the spec's CekiBotStrategy interface name. */
export type CekiBotStrategy = CekiBotAI;

export function getAlgorithmName(difficulty: BotDifficulty): 'FSM' | 'BT' | 'HTN' {
  switch (difficulty) {
    case 'EASY_FSM':
      return 'FSM';
    case 'MEDIUM_BT':
      return 'BT';
    case 'HARD_HTN':
      return 'HTN';
  }
}

export function getBotLevelLabel(level: BotLevel = 'MEDIUM'): 'Low' | 'Medium' | 'High' {
  switch (level) {
    case 'LOW':
      return 'Low';
    case 'MEDIUM':
      return 'Medium';
    case 'HIGH':
      return 'High';
  }
}
