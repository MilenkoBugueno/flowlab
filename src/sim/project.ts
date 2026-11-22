import { withSimulationSettings } from "./settings";
import { scenarios } from "./scenarios";
import type { PhaseSettings, ProjectPhase, ScenarioConfig, ScenarioId } from "./types";
import { validateInitialFeatureBacklog } from "./initialFeatureBacklog";
import { withWorkflow } from "./workflow";

export const PROJECT_FILE_VERSION = 1;

export interface ProjectFile {
  formatVersion: number;
  name: string;
  seed: number;
  config: ScenarioConfig;
  phases: ProjectPhase[];
}

/** The independently selectable flow policies for one editable phase. */
export interface PhaseInterventions {
  wipLimits: boolean;
  featureFocus: boolean;
  backlogRanking: boolean;
  /** Optional for backward compatibility with saved editable phase plans. */
  stopFeatureBatching?: boolean;
}

export function noPhaseInterventions(): PhaseInterventions {
  return { wipLimits: false, featureFocus: false, backlogRanking: false, stopFeatureBatching: false };
}

/** Editable GUI representation of a project phase. */
export interface PhasePlanEntry {
  id: string;
  /** Legacy profile retained so existing saved plans and BDD scenarios still load. */
  scenarioId?: ScenarioId;
  /** Explicit policies take precedence over a legacy scenario profile. */
  interventions?: PhaseInterventions;
  durationDays: number;
  /** Retains custom imported phase values while policies are edited. */
  settings?: PhaseSettings;
}

const clone = <T>(value: T): T => JSON.parse(JSON.stringify(value)) as T;

export function phaseSettingsFor(config: ScenarioConfig): PhaseSettings {
  return {
    arrivalRatePerDay: config.arrivalRatePerDay,
    baseRates: clone(config.baseRates),
    serviceEffort: clone(config.serviceEffort),
    operatingAssumptions: clone(config.operatingAssumptions ?? {}),
    wipLimits: config.wipLimits && clone(config.wipLimits),
    backlogRanking: config.backlogRanking,
    stopFeatureBatching: config.stopFeatureBatching,
    wipAssistanceEffectiveness: config.wipAssistanceEffectiveness ?? 0.75,
    incident: config.incident && clone(config.incident),
    swarm: config.swarm && clone(config.swarm),
    featureFocus: config.featureFocus && clone(config.featureFocus),
  };
}

export function phaseInterventionsForScenario(scenarioId: ScenarioId | undefined): PhaseInterventions {
  const includesWipAndSwarming = scenarioId === "combined" || scenarioId === "combinedRanking";
  return {
    wipLimits: scenarioId === "wip" || includesWipAndSwarming,
    featureFocus: scenarioId === "swarm" || includesWipAndSwarming,
    backlogRanking: scenarioId === "ranking" || scenarioId === "combinedRanking",
    stopFeatureBatching: false,
  };
}

export function phaseInterventionsForEntry(entry: PhasePlanEntry): PhaseInterventions {
  return entry.interventions ?? phaseInterventionsForScenario(entry.scenarioId);
}

export function phaseInterventionLabel(interventions: PhaseInterventions): string {
  const labels = [
    interventions.wipLimits && "WIP Limits",
    interventions.featureFocus && "Swarming",
    interventions.backlogRanking && "Order backlog by ranking",
    interventions.stopFeatureBatching && "Stop feature batching",
  ].filter((label): label is string => Boolean(label));
  return labels.length ? labels.join(" + ") : "Baseline";
}

export function projectPhasesForPlan(header: ScenarioConfig, plan: PhasePlanEntry[]): ProjectPhase[] {
  if (!plan.length) throw new Error("A phase plan needs at least one phase.");
  let startDay = 0;
  return plan.map((entry) => {
    if (!Number.isInteger(entry.durationDays) || entry.durationDays <= 0) {
      throw new Error("A phase duration must be a positive whole number.");
    }
    const interventions = phaseInterventionsForEntry(entry);
    // Imported phase settings can contain deliberate rate/capacity differences.
    // Treat them as the base and only replace the composable flow policies.
    const importedSettings = entry.settings && clone(entry.settings);
    const importedLimits = importedSettings?.wipLimits;
    const phaseBase = importedSettings
      ? {
        ...header,
        ...importedSettings,
        // An empty map explicitly clears WIP for a non-WIP phase. It is not a
        // configured set of limits to reuse when that phase is later enabled.
        wipLimits: importedLimits && Object.keys(importedLimits).length ? importedLimits : header.wipLimits,
      }
      : header;
    const settings = phaseSettingsFor(configForPhaseInterventions(phaseBase, interventions));
    // Project settings are JSON, so `undefined` would disappear and the
    // header's global WIP settings could leak into a baseline phase. An empty
    // map is the explicit "no WIP policy" value.
    if (!interventions.wipLimits) settings.wipLimits = {};
    const phase: ProjectPhase = {
      id: entry.id,
      label: entry.interventions === undefined && entry.scenarioId
        ? scenarios[entry.scenarioId].label
        : phaseInterventionLabel(interventions),
      startDay,
      endDay: startDay + entry.durationDays - 1,
      settings: clone(settings),
    };
    startDay = phase.endDay + 1;
    return phase;
  });
}

/**
 * Phase interventions are not a replacement for the global model. This retains
 * the workflow, rates, capacities, and initial settings edited in the cockpit
 * while applying every independently enabled flow policy to the phase.
 */
function configForPhaseInterventions(header: ScenarioConfig, interventions: PhaseInterventions): ScenarioConfig {
  const defaultWipLimits = Object.fromEntries(
    header.workflow.stages.slice(1, -1).map((stage) => [stage, 5]),
  );
  return {
    ...header,
    wipLimits: interventions.wipLimits ? header.wipLimits ?? defaultWipLimits : undefined,
    featureFocus: interventions.featureFocus ? { startDay: 0 } : undefined,
    backlogRanking: interventions.backlogRanking,
    stopFeatureBatching: interventions.stopFeatureBatching === true,
    incident: undefined,
    swarm: undefined,
  };
}

export function phasePlanFromProject(project: ProjectFile): PhasePlanEntry[] {
  return project.phases.map((phase) => {
    const profile = (Object.values(scenarios).find((scenario) => scenario.label === phase.label)?.id ?? "baseline") as ScenarioId;
    return {
      id: phase.id,
      scenarioId: profile,
      interventions: {
        wipLimits: Object.keys(phase.settings.wipLimits ?? {}).length > 0,
        featureFocus: phase.settings.featureFocus !== undefined,
        backlogRanking: phase.settings.backlogRanking === true,
        stopFeatureBatching: phase.settings.stopFeatureBatching === true,
      },
      durationDays: phase.endDay - phase.startDay + 1,
      settings: clone(phase.settings),
    };
  });
}

export function configForProjectDay(config: ScenarioConfig, day: number): { config: ScenarioConfig; phase?: ProjectPhase } {
  const phase = config.projectPhases?.find((candidate) => day >= candidate.startDay && day <= candidate.endDay);
  if (!phase) return { config };
  return {
    phase,
    config: {
      ...config,
      ...clone(phase.settings),
      projectPhases: undefined,
    },
  };
}

/**
 * Build an apples-to-apples comparison run. Operational inputs—including
 * per-phase rates and concurrency—stay intact; only the flow policies
 * controlled by the phase plan are removed.
 */
export function baselineConfigForComparison(config: ScenarioConfig): ScenarioConfig {
  const withoutFlowPolicies = (settings: PhaseSettings): PhaseSettings => ({
    ...clone(settings),
    // An explicit empty map is how a baseline phase is represented in a
    // project plan. Preserve that representation so the reference run has the
    // same all-baseline phase behavior as the plan shown in the CFD.
    wipLimits: {},
    featureFocus: undefined,
    backlogRanking: false,
    stopFeatureBatching: false,
  });
  return {
    ...clone(config),
    wipLimits: undefined,
    featureFocus: undefined,
    backlogRanking: false,
    stopFeatureBatching: false,
    projectPhases: config.projectPhases?.map((phase) => ({
      ...clone(phase),
      label: "Baseline",
      settings: withoutFlowPolicies(phase.settings),
    })),
  };
}

export function createProjectFile(config: ScenarioConfig, seed: number, name = "FlowLab project"): ProjectFile {
  const { projectPhases: existingPhases, ...header } = clone(config);
  const phases = existingPhases?.length
    ? clone(existingPhases)
    : [{ id: "phase-1", label: config.label, startDay: 0, endDay: config.horizonDays - 1, settings: phaseSettingsFor(config) }];
  return { formatVersion: PROJECT_FILE_VERSION, name, seed, config: header, phases };
}

function assertRecord(value: unknown, label: string): asserts value is Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error(`${label} must be an object.`);
}

function validatePhaseTimeline(phases: ProjectPhase[], horizonDays: number) {
  if (!phases.length) throw new Error("A project file needs at least one settings phase.");
  const ordered = [...phases].sort((a, b) => a.startDay - b.startDay);
  let expectedStartDay = 0;
  for (const phase of ordered) {
    if (!Number.isInteger(phase.startDay) || !Number.isInteger(phase.endDay) || phase.startDay < 0 || phase.endDay < phase.startDay || phase.endDay >= horizonDays) {
      throw new Error("Project phase days must be within the simulation horizon.");
    }
    if (phase.startDay !== expectedStartDay) {
      if (phase.startDay < expectedStartDay) throw new Error("Project phases cannot overlap.");
      throw new Error("Project phases must cover every simulation day exactly once.");
    }
    expectedStartDay = phase.endDay + 1;
  }
  if (expectedStartDay !== horizonDays) throw new Error("Project phases must cover every simulation day exactly once.");
}

function validatePhaseSettings(header: ScenarioConfig, phase: ProjectPhase): ProjectPhase {
  assertRecord(phase.settings, `Settings for phase ${phase.label}`);
  const settings = phase.settings as unknown as Record<string, unknown>;
  for (const initialOnly of ["workflow", "horizonDays", "warmupDays", "initialBacklog", "initialInventory", "featureBacklog", "initialFeatureBacklog", "seed"]) {
    if (initialOnly in settings) throw new Error("Initial backlog, workflow, horizon, and seed settings belong to the project header.");
  }
  const phaseConfig = { ...header, ...phase.settings, projectPhases: undefined };
  withSimulationSettings(phaseConfig, {
    arrivalRatePerDay: phase.settings.arrivalRatePerDay,
    baseRates: phase.settings.baseRates,
    operatingAssumptions: phase.settings.operatingAssumptions,
    wipAssistanceEffectiveness: phase.settings.wipAssistanceEffectiveness,
    backlogRanking: phase.settings.backlogRanking,
    stopFeatureBatching: phase.settings.stopFeatureBatching,
    featureFocus: phase.settings.featureFocus ?? null,
    incident: phase.settings.incident,
    swarm: phase.settings.swarm,
  });
  for (const [stage, limits] of Object.entries(phase.settings.wipLimits ?? {})) {
    if (!header.workflow.stages.includes(stage) || !Number.isInteger(limits) || (limits ?? -1) < 0) {
      throw new Error("Project phase WIP limits must be non-negative whole numbers for workflow stages.");
    }
  }
  return clone(phase);
}

export function parseProjectFile(contents: string): ProjectFile {
  let raw: unknown;
  try {
    raw = JSON.parse(contents);
  } catch {
    throw new Error("The selected file is not valid JSON.");
  }
  assertRecord(raw, "Project file");
  if (raw.formatVersion !== PROJECT_FILE_VERSION) throw new Error("The project-file version is not supported.");
  if (typeof raw.name !== "string" || !raw.name.trim()) throw new Error("A project file needs a name.");
  if (!Number.isInteger(raw.seed) || (raw.seed as number) < 0) throw new Error("A project file seed must be a non-negative whole number.");
  assertRecord(raw.config, "Project configuration");
  const headerInput = raw.config as unknown as ScenarioConfig;
  const header = withWorkflow({ ...headerInput, projectPhases: undefined }, headerInput.workflow?.stages ?? []);
  if (header.initialFeatureBacklog) header.initialFeatureBacklog = validateInitialFeatureBacklog(header.initialFeatureBacklog);
  if (!Number.isInteger(header.horizonDays) || header.horizonDays < 1) throw new Error("The project horizon must be a positive whole number.");
  if (!Array.isArray(raw.phases)) throw new Error("Project phases must be an array.");
  const phases = raw.phases as ProjectPhase[];
  validatePhaseTimeline(phases, header.horizonDays);
  const validatedPhases = phases.map((phase) => validatePhaseSettings(header, phase));
  return { formatVersion: PROJECT_FILE_VERSION, name: raw.name, seed: raw.seed as number, config: clone(header), phases: validatedPhases };
}

export function configFromProjectFile(project: ProjectFile): ScenarioConfig {
  return { ...clone(project.config), projectPhases: clone(project.phases) };
}
