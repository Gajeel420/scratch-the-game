export interface StateDef {
  stateNumber: number;
  type: string;
  movetype: string;
  physics: string;
  animNumber?: string;
  velSet?: string;
  ctrl?: string;
  powerAdd?: string;
  juggle?: string;
  facep2?: string;
  hitDefPersist?: string;
  moveHitPersist?: string;
  hitCountPersist?: string;
  sprPriority?: string;
  /** Raw key-value pairs not mapped above */
  extra: Record<string, string>;
}

export interface StateController {
  type: string;
  label?: string;
  /** trigger conditions */
  triggers: Record<string, string[]>;
  /** controller parameters */
  params: Record<string, string>;
}

export interface State {
  stateDef: StateDef;
  controllers: StateController[];
}

export interface CnsFile {
  states: State[];
  /** Top-level variables defined before any statedef */
  variables: Record<string, string>;
}
