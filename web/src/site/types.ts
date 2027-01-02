import type { FreePerson } from '../overview/overlap.js';
import type { Standing } from '../../../shared/coverage.js';
import type { TimeOfDay } from '../../../shared/dates.js';

export interface Member {
    id: string;
    username: string;
    displayName: string;
    avatarUrl: string;
}

export type PlanStatus = 'interest' | 'collecting' | 'closed' | 'cancelled';

export type Answer = 'yes' | 'no';

export interface Participant {
    userId: string;
    displayName: string;
    avatarUrl: string;
    confirmed: boolean;
    vote: Answer | null;
    voteReason: string | null;
    override: Answer | null;
    invited: boolean;
    dmsClosed?: boolean;
    in?: boolean | null;
    inReason?: string | null;
    standing?: Standing;
    daysLeft?: number;
    coveredUntil?: string | null;
    unanswered?: [string, string][];
    sentBack?: { byName: string } | null;
    updatedAt?: string | null;
}

export interface AvailabilityDay {
    date: string;
    hours: number[];
}

export interface Plan {
    planId: string;
    name: string;
    description: string;
    //Both null while it has no dates, so nothing that reads them is drawn then
    start: string;
    end: string;
    status: PlanStatus;
    allowedWeekdays: number[] | null;
    timeOfDay: TimeOfDay;
    guildName: string;
    chosenDate: string | null;
    chosenTime: string | null;
    chosenNote: string | null;
    timeZone: string;
}

export interface PlanScreen {
    plan: Plan;
    role?: 'host' | 'guest';
    canJoin?: boolean;
    confirmed: boolean;
    confirmedCount: number;
    totalParticipants: number;
    availability: AvailabilityDay[];
    coveredUntil?: string | null;
    in?: Joining;
    inReason?: string | null;
    ask?: string;
    toFill?: string[];
    timeZone: string;
}

export interface ComparePlan extends Plan {
    guildId: string;
    probeActive: boolean;
    repeatWeeks: number | null;
    repeatBy?: string | null;
    repeatedFrom: string | null;
    repeatedInto: string | null;
    threadUrl: string | null;
    rev?: number;
    createdBy?: string;
}

export type EditChange =
    | { type: 'name'; from: string; to: string }
    | { type: 'description'; to: string }
    | { type: 'set'; date: string; time: string | null }
    | { type: 'day'; from: string; date: string; time: string | null }
    | { type: 'time'; from: string | null; to: string | null }
    | { type: 'collect'; start: string; end: string; allowedWeekdays: number[] | null }
    | { type: 'window'; start: string; end: string; allowedWeekdays: number[] | null }
    | { type: 'timeOfDay'; to: TimeOfDay }
    | { type: 'repeat'; from: number | null; to: number | null }
    | { type: 'added'; names: string[] }
    | { type: 'removed'; names: string[] }
    | { type: 'hosts'; added: string[]; removed: string[] };

interface EventBase {
    at: string;
    by: string;
    byName: string;
}

export type PlanEvent =
    | (EventBase & { type: 'created'; interest?: boolean })
    | (EventBase & { type: 'made' })
    | (EventBase & { type: 'chosen'; date: string; time: string | null; probe: boolean })
    | (EventBase & { type: 'moved'; date: string; time: string | null; probe: boolean; from: string })
    //Nothing writes the next three any more, but older plans have them stored
    | (EventBase & { type: 'voided'; from: string; reason: string | null })
    | (EventBase & { type: 'range'; start: string; end: string })
    | (EventBase & { type: 'weekdays'; allowedWeekdays: number[] | null })
    | (EventBase & { type: 'dates'; start: string; end: string; allowedWeekdays: number[] | null; added: number; reopened: boolean })
    | (EventBase & { type: 'details'; renamed: boolean })
    | (EventBase & { type: 'added'; count: number })
    | (EventBase & { type: 'left' })
    | (EventBase & { type: 'rejoined' })
    | (EventBase & { type: 'reminded'; kind: 'availability' | 'vote'; count: number })
    | (EventBase & { type: 'when'; time: string | null; quiet?: boolean })
    | (EventBase & { type: 'confirmations'; active: boolean })
    | (EventBase & { type: 'repeat'; repeatWeeks: number | null })
    | (EventBase & { type: 'repeated'; planId: string })
    | (EventBase & { type: 'repeatended' })
    | (EventBase & { type: 'cancelled' })
    | (EventBase & { type: 'tookon' })
    | (EventBase & { type: 'edited'; changes: EditChange[]; quiet: boolean });

export interface CompareScreen {
    plan: ComparePlan;
    role?: 'host' | 'guest';
    canJoin?: boolean;
    hosts?: string[];
    hostIds?: string[];
    canTakeOn?: boolean;
    isPlanner?: boolean;
    seesDays?: boolean;
    unansweredCounts?: Record<string, number>;
    you?: { vote: Answer | null; invited: boolean; interested?: boolean } | null;
    participants: Participant[];
    youAreIn: boolean;
    confirmedCount: number;
    totalParticipants: number;
    freeByDate: Record<string, FreePerson[]>;
    history: PlanEvent[];
}

export interface EditPreview {
    changes: EditChange[];
    settled: number;
    asked: number;
    messages: { kind: 'post' | 'card' | 'invite' | 'took off' | 'picked'; to: 'thread' | string[]; text: string }[];
    quietly: { name: string; why: 'cleared' | 'changed' | 'vote' | 'answer' | 'days' }[];
}

export interface TakeOnOffer {
    plan: { planId: string; name: string; guildName: string };
    role: null;
    canTakeOn: true;
    hosts: string[];
}

export interface PlanLink {
    planId: string;
    name: string;
}

export interface SavedForPlan {
    confirmedCount: number;
    totalParticipants: number;
    savedDays: number;
    answers?: PlanLink[];
    in?: Joining;
    ask?: string;
    toFill?: string[];
}

export type Joining = boolean | null;

export interface Joined {
    in: boolean;
    ask: string;
    toFill: string[];
    told: string[];
    missed: string[];
}

export interface Voted {
    vote: Answer;
    told: string[];
    missed: string[];
}

export interface LeftPlan {
    told: string[];
    missed: string[];
}

export interface TimetableScreen {
    availability: AvailabilityDay[];
    lastFilled: string | null;
    lastUpdatedAt: string | null;
    coveredUntil?: string | null;
    timeZone: string;
}

export interface SavedTimetable {
    savedDays: number;
    answers?: PlanLink[];
}

export interface GuildInfo {
    guildId: string;
    guildName: string;
    isMember: boolean;
    isPlanner: boolean;
}

export interface UserGuild {
    guildId: string;
    guildName: string;
    iconUrl: string | null;
    setupComplete: boolean;
    isPlanner: boolean;
}

export interface UserPlan {
    planId: string;
    name: string;
    guildName: string;
    status: PlanStatus;
    start: string;
    end: string;
    chosenDate: string | null;
    chosenTime: string | null;
    timeZone: string;
    inIt: boolean;
    filledIn: boolean;
    mine: boolean;
    role?: 'host' | 'guest';
    hosts?: string[];
    repeatWeeks?: number | null;
    onList?: boolean;
    standing?: Standing | null;
    daysLeft?: number;
    movedBack?: boolean;
    datesPassed?: boolean;
    answer?: Answer | null;
    invited?: boolean;
    readyToPick?: boolean;
}

export interface PlanTemplate {
    name: string;
    description: string;
    allowedWeekdays: number[] | null;
    timeOfDay: TimeOfDay;
    isPublic: boolean;
    participantIds: string[];
    hostIds?: string[];
}
