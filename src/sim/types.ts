export type Stage = string;
export type ActiveStage = string;
export type ItemStatus = "waiting" | "active" | "blocked" | "done";
export type WorkItemType = "PBI" | "Bug";
export type ScenarioId = "baseline" | "swarm" | "wip" | "combined" | "ranking" | "combinedRanking";

export interface WorkflowConfig {
  stages: Stage[];
  /** Passive handoff buffers: visible in the flow, but do not receive processing capacity. */
  handoffStages?: Stage[];
}

export interface CapacityIncident {
  stage: ActiveStage;
  startDay: number;
  endDay: number;
  ratePerDay: number;
}

export interface SwarmPolicy {
  startDay: number;
  durationDays: number;
  sourceStage: ActiveStage;
  targetStage: ActiveStage;
  capacityShift: number;
  rampUpEffectiveness: number;
}

export interface OperatingAssumptions {
  focusWip: number;
  maximumConcurrency: number;
  taskSwitchingLossRatio: number;
}

export interface InitialBacklog {
  pbiCount: number;
  bugCount: number;
}

export type InitialInventory = Partial<Record<Stage, InitialBacklog>>;

export interface FeatureBacklogConfig {
  featureCount: number;
  minPbisPerFeature: number;
  maxPbisPerFeature: number;
  baseBugEffort: number;
  feedbackDelayEffortFactor: number;
}

/** A portable definition of the Features and PBIs available on simulation day 0. */
export interface InitialFeatureBacklogItem {
  id: string;
  shortTitle: string;
}

export interface InitialFeatureBacklogFeature extends InitialFeatureBacklogItem {
  pbis: InitialFeatureBacklogItem[];
}

export interface InitialFeatureBacklog {
  formatVersion: 1;
  features: InitialFeatureBacklogFeature[];
}

export interface FeatureFocusPolicy {
  /**
   * First simulated day on which Swarming may borrow spare capacity.
   * A priority focus is active only when WIP limits and Backlog ranking are also enabled.
   */
  startDay: number;
}

/** Settings that may change while a project simulation is already running. */
export interface PhaseSettings {
  arrivalRatePerDay: number;
  baseRates: Partial<Record<ActiveStage, number>>;
  serviceEffort: Partial<Record<ActiveStage, { min: number; max: number }>>;
  operatingAssumptions: Partial<Record<ActiveStage, OperatingAssumptions>>;
  wipLimits?: Partial<Record<Stage, number>>;
  backlogRanking?: boolean;
  /** Let individual PBIs move downstream before every PBI in their Feature is developed. */
  stopFeatureBatching?: boolean;
  wipAssistanceEffectiveness: number;
  incident?: CapacityIncident;
  swarm?: SwarmPolicy;
  featureFocus?: FeatureFocusPolicy;
}

export interface ProjectPhase {
  id: string;
  label: string;
  startDay: number;
  endDay: number;
  settings: PhaseSettings;
}

export interface Feature {
  id: string;
  title: string;
  /** Ranking 1 is highest; assigned by Feature creation order. */
  ranking: number;
  pbiIds: string[];
  bugIds: string[];
  /** Day on which the last PBI first entered the final active workflow stage. */
  handoffAt?: number;
  completedAt?: number;
}

export interface ScenarioConfig {
  id: ScenarioId;
  label: string;
  summary: string;
  workflow: WorkflowConfig;
  horizonDays: number;
  warmupDays: number;
  arrivalRatePerDay: number;
  initialBacklog?: InitialBacklog;
  initialInventory?: InitialInventory;
  featureBacklog?: FeatureBacklogConfig;
  /** Imported Feature/PBI definitions. When present, this replaces generated Features. */
  initialFeatureBacklog?: InitialFeatureBacklog;
  featureFocus?: FeatureFocusPolicy;
  batchDays: number[];
  batchSize: number;
  baseRates: Partial<Record<ActiveStage, number>>;
  serviceEffort: Partial<Record<ActiveStage, { min: number; max: number }>>;
  operatingAssumptions?: Partial<Record<ActiveStage, OperatingAssumptions>>;
  wipLimits?: Partial<Record<Stage, number>>;
  /** Select the highest-ranked eligible Feature work from Backlog first while active. */
  backlogRanking?: boolean;
  /** Let individual PBIs move downstream before every PBI in their Feature is developed. */
  stopFeatureBatching?: boolean;
  /** Legacy serialized name; controls the effectiveness of Swarming assistance. */
  wipAssistanceEffectiveness?: number;
  incident?: CapacityIncident;
  swarm?: SwarmPolicy;
  /** Optional start-of-day policy timeline supplied by a project file. */
  projectPhases?: ProjectPhase[];
}

export interface WorkItem {
  id: string;
  title: string;
  type: WorkItemType;
  initial: boolean;
  arrivedAt: number;
  /** Seeded random queue position assigned when the item is created. */
  positionId: number;
  /** Inherited from a linked Feature; ranking 1 is highest. */
  ranking?: number;
  stage: Stage;
  status: ItemStatus;
  active: boolean;
  progressPercent: number;
  totalEffort: number;
  completedEffort: number;
  plannedEffort: Partial<Record<ActiveStage, number>>;
  effortRemaining: number;
  enteredAt: Partial<Record<Stage, number>>;
  startedAt: Partial<Record<ActiveStage, number>>;
  firstStartedAt?: number;
  completedAt?: number;
  featureId?: string;
  featureTitle?: string;
  originatingPbiId?: string;
  developedAt?: number;
  testedAt?: number;
  feedbackDelayDays?: number;
  feedbackBugId?: string;
  history: ItemTimelineState[];
}

export interface ItemTimelineState {
  day: number;
  stage: Stage;
  active: boolean;
  progressPercent: number;
  startDate?: number;
  completionDate?: number;
}

export interface FlowEvent {
  day: number;
  type: "arrival" | "entered-stage" | "started" | "completed" | "blocked";
  itemId: string;
  stage: Stage;
}

export interface DailySnapshot {
  day: number;
  states: Record<Stage, number>;
  active: Record<ActiveStage, number>;
  waiting: Record<Stage, number>;
  arrivals: number;
  completions: number;
  externalBacklog: number;
  capacityAssistance?: CapacityAssistance[];
  operatingCapacity?: DailyOperatingCapacity[];
  featureFocus?: FeatureFocusState;
  projectPhase?: { id: string; label: string };
}

export interface CapacityAssistance {
  from: ActiveStage;
  to: ActiveStage;
  capacity: number;
  effectiveness: number;
  reason?: "wip-assistance" | "completion-focus" | "swarming";
  featureId?: string;
}

export interface FeatureFocusState {
  id: string;
  title: string;
}

export interface DailyOperatingCapacity {
  stage: ActiveStage;
  concurrentItems: number;
  baseCapacity: number;
  effectiveCapacity: number;
  taskSwitchingLoss: number;
}

export interface DailyMovement {
  from: Stage | "External";
  to: Stage;
  count: number;
}

export interface DailyLogEntry {
  day: number;
  seed: number;
  movements: DailyMovement[];
  featureFocus?: FeatureFocusState;
  projectPhase?: { id: string; label: string };
}

export interface Metrics {
  completedItems: number;
  completedFeatures: number;
  throughputPerWeek: number;
  medianCycleTime: number | null;
  p85CycleTime: number | null;
  maxReviewWip: number;
  reviewQueueDays: number;
  totalQueueDays: number;
  meanWip: number;
  totalTaskSwitchingLoss: number;
  littlesLawEstimate: number | null;
}

export interface SimulationResult {
  config: ScenarioConfig;
  seed: number;
  items: WorkItem[];
  features: Feature[];
  events: FlowEvent[];
  snapshots: DailySnapshot[];
  dailyLog: DailyLogEntry[];
  metrics: Metrics;
}

export interface MeanSimulationResult {
  config: ScenarioConfig;
  seeds: number[];
  runs: SimulationResult[];
  snapshots: DailySnapshot[];
  metrics: Metrics;
}

export type SimulationViewResult = SimulationResult | MeanSimulationResult;
