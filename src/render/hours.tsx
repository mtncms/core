import {
    hasCapability,
    type Amenity,
    type CalendarDay,
    type OpeningSchedule,
    type Region,
} from "../data/types.ts";
import type { MessageKey, Says, Translator } from "../i18n/translator.ts";
import { contentPath } from "../revalidate.ts";
import { findPublished, type EventDoc } from "./contentBlocks.tsx";
import type { RenderContext } from "./context.ts";
import {
    dayKey,
    formatClock,
    formatDay,
    formatEventDates,
    formatHours,
    formatTime,
    shortDayPeriod,
} from "./format.ts";
import {
    HoursCalendar,
    type CalendarCell,
    type CalendarEvent,
    type CalendarMonth,
} from "./HoursCalendar.tsx";
import { Section } from "./section.tsx";

/**
 * The hours block: the resort's regular weekly hours, then a calendar of
 * the days it's open, rendered from the data source, with the site's
 * events on their days unless the editor turns them off. Amenities' hours are left out unless the editor
 * asks for them; their own pages show them.
 */
export async function Hours({
    block,
    context,
}: {
    block: Record<string, unknown>;
    context: RenderContext;
}) {
    const { data, source, t } = context;
    const showRegular = block.showRegularHours !== false;
    const showCalendar = block.showCalendar !== false;
    const showEvents = showCalendar && block.showCalendarEvents !== false;
    const showAmenities =
        block.showAmenityHours === true && hasCapability(source, "amenities");
    const chosen = chosenAmenities(block.amenities);
    if (!showRegular && !showCalendar && !showAmenities) return null;

    const [schedules, [calendar, events], resort, amenities] =
        await Promise.all([
            showRegular ? data.getHours().catch(() => null) : [],
            showCalendar
                ? data.getCalendar().then(
                      async (days) =>
                          [
                              days,
                              showEvents
                                  ? await calendarEventDocs(context, days)
                                  : [],
                          ] as const,
                      () => [null, []] as const
                  )
                : ([[], []] as const),
            data.getResort().catch(() => undefined),
            showAmenities ? data.getAmenities().catch(() => []) : [],
        ]);
    if (schedules === null && calendar === null) {
        return (
            <Section name="hours">
                <p className="mtn-muted">{t("unavailable.hours")}</p>
            </Section>
        );
    }
    const timeZone = resort?.timezone ?? context.settings.timezone;
    const today = dayKey(new Date(), timeZone);

    return (
        <section className="mtn-block mtn-hours-page" data-block="hours">
            {showRegular && schedules ? (
                <RegularHours schedules={schedules} today={today} t={t} />
            ) : null}
            {showAmenities ? (
                <AmenityHours
                    t={t}
                    today={today}
                    amenities={
                        chosen.length
                            ? pickAmenities(amenities, chosen)
                            : [...amenities].sort((a, b) =>
                                  a.name.localeCompare(b.name, t.locale)
                              )
                    }
                />
            ) : null}
            {!showCalendar ? null : calendar ? (
                <section
                    className="mtn-report__section"
                    data-section="calendar"
                    aria-labelledby="hours-calendar-heading"
                >
                    <HoursCalendar
                        headingId="hours-calendar-heading"
                        messages={t.pick(
                            "calendar.heading",
                            "calendar.prevMonth",
                            "calendar.nextMonth",
                            "calendar.today",
                            "calendar.closed",
                            "calendar.events"
                        )}
                        {...calendarMonths(
                            calendar.map((day) => ({
                                ...day,
                                amenities: showAmenities
                                    ? pickAmenities(day.amenities, chosen)
                                    : [],
                            })),
                            today,
                            resort?.region,
                            t,
                            eventsByDay(events, timeZone, t.locale, (slug) =>
                                context.href(contentPath("events", slug))
                            )
                        )}
                    />
                </section>
            ) : (
                <p className="mtn-muted">{t("unavailable.calendar")}</p>
            )}
        </section>
    );
}

/** The amenities the editor picked, by ID; none means all of them. */
function chosenAmenities(rows: unknown): string[] {
    if (!Array.isArray(rows)) return [];
    return rows.flatMap((row) => {
        const id = (row as { amenity?: unknown } | null)?.amenity;
        return typeof id === "string" && id ? [id] : [];
    });
}

/** The chosen amenities, in the editor's order, or all of them. */
export function pickAmenities<T extends { id: string }>(
    items: T[],
    chosen: string[]
): T[] {
    if (!chosen.length) return items;
    return chosen.flatMap((id) => items.find((item) => item.id === id) ?? []);
}

// Regular hours

/**
 * How many days ahead a schedule that hasn't started shows beside the
 * current ones, and how soon a schedule's end must come for it to say so.
 */
export const UPCOMING_DAYS = 30;

/** A schedule as the hours show it, with the dates it should mention. */
export interface ShownSchedule<T extends OpeningSchedule = OpeningSchedule> {
    schedule: T;
    /** The day it starts, when that's after today. */
    from?: string;
    /**
     * The day it ends, when that's within {@link UPCOMING_DAYS} of today
     * or its start, whichever is later.
     */
    through?: string;
}

/** `day` ("YYYY-MM-DD") moved by `days`. */
function addDays(day: string, days: number): string {
    const date = new Date(`${day}T12:00:00Z`);
    date.setUTCDate(date.getUTCDate() + days);
    return date.toISOString().slice(0, 10);
}

/**
 * The schedules to show: those in effect today (Monday's first), then
 * those starting within {@link UPCOMING_DAYS}, in the order they start.
 * When none is in effect or starting that soon (between seasons), the
 * next to start, with those starting within as long after it. A schedule
 * mentions its start when that's after today, and its end when that comes
 * within as many days of today or its start, whichever is later: a season
 * says when it ends, a holiday period how long it lasts. `upcoming` is
 * true when none is in effect.
 */
export function shownSchedules<T extends OpeningSchedule>(
    schedules: T[],
    today: string,
    inEffect: (schedule: T) => boolean = (schedule) =>
        schedule.validFrom <= today && today <= schedule.validThrough
): { schedules: ShownSchedule<T>[]; upcoming: boolean } {
    const current = schedules.filter(inEffect);
    const later = schedules.filter(
        (schedule) => !inEffect(schedule) && schedule.validFrom > today
    );
    const first = later.map((schedule) => schedule.validFrom).sort()[0];
    const soon = (anchor: string) => {
        const until = addDays(anchor, UPCOMING_DAYS);
        return later.filter((schedule) => schedule.validFrom <= until);
    };
    let upcoming = soon(today);
    if (!current.length && !upcoming.length && first) upcoming = soon(first);
    const firstDay = (schedule: T) =>
        Math.min(...schedule.days.map(weekdayIndex), 7);
    const byDay = (a: T, b: T) => firstDay(a) - firstDay(b);
    const shown = (schedule: T): ShownSchedule<T> => ({
        schedule,
        ...(schedule.validFrom > today ? { from: schedule.validFrom } : {}),
        ...(schedule.validThrough <=
        addDays(
            schedule.validFrom > today ? schedule.validFrom : today,
            UPCOMING_DAYS
        )
            ? { through: schedule.validThrough }
            : {}),
    });
    return {
        schedules: [
            ...[...current].sort(byDay),
            ...upcoming.sort(
                (a, b) => a.validFrom.localeCompare(b.validFrom) || byDay(a, b)
            ),
        ].map(shown),
        upcoming: !current.length,
    };
}

/**
 * When a shown schedule starts or ends, in words: "From Fri, Dec 18",
 * "Until Thu, Dec 17", "Sat, Dec 19 – Sun, Jan 3"; null when neither.
 */
export function scheduleDates(
    { from, through }: Omit<ShownSchedule, "schedule">,
    t: Says<"hoursPage.from" | "hoursPage.until">
): string | null {
    const { locale } = t;
    if (from && through) {
        return `${formatDay(from, locale)} – ${formatDay(through, locale)}`;
    }
    if (from) return t("hoursPage.from", { date: formatDay(from, locale) });
    if (through) {
        return t("hoursPage.until", { date: formatDay(through, locale) });
    }
    return null;
}

const WEEKDAYS = [
    "Monday",
    "Tuesday",
    "Wednesday",
    "Thursday",
    "Friday",
    "Saturday",
    "Sunday",
];

/** Monday is 0; a day MtnCMS doesn't know, 7. */
function weekdayIndex(day: string): number {
    const index = WEEKDAYS.indexOf(day);
    return index === -1 ? 7 : index;
}

/** A weekday's name in the locale; Monday is 0. */
function weekdayName(
    day: number,
    locale: string,
    width: "long" | "short" = "long"
): string {
    // January 2, 2023 was a Monday.
    return new Intl.DateTimeFormat(locale, {
        timeZone: "UTC",
        weekday: width,
    }).format(new Date(Date.UTC(2023, 0, 2 + day)));
}

/**
 * A schedule's days in words: "Every day", "Monday – Friday",
 * "Saturday & Sunday", or runs of them, e.g. "Monday, Thursday – Sunday".
 */
export function formatWeekdays(
    days: string[],
    t: Says<"hoursPage.everyDay" | "hoursPage.dayPair">
): string {
    const set = new Set(days.map(weekdayIndex).filter((day) => day < 7));
    if (set.size === 7) return t("hoursPage.everyDay");
    if (!set.size) return "";
    // Start after a day it's closed, so a run over the weekend
    // ("Friday – Monday") stays whole.
    let start = 0;
    if (set.has(0) && set.has(6)) {
        while (set.has(start)) start++;
    }
    const runs: number[][] = [];
    for (let offset = 0; offset < 7; offset++) {
        const day = (start + offset) % 7;
        if (!set.has(day)) continue;
        const run = runs.at(-1);
        if (run && (run.at(-1)! + 1) % 7 === day) run.push(day);
        else runs.push([day]);
    }
    return runs
        .map((run) => {
            const [first, last] = [
                weekdayName(run[0]!, t.locale),
                weekdayName(run.at(-1)!, t.locale),
            ];
            if (run.length === 1) return first;
            return run.length === 2
                ? t("hoursPage.dayPair", { first, last })
                : `${first} – ${last}`;
        })
        .join(", ");
}

/** "9:00 AM – 4:00 PM" as short as it reads, for big figures: "9am – 4pm". */
function shortHours(
    hours: { opens: string; closes: string },
    locale: string
): string {
    return `${formatShortClock(hours.opens, locale)} – ${formatShortClock(hours.closes, locale)}`;
}

/** The weekly schedules, as tiles like the snow report's snow figures. */
function RegularHours({
    schedules: all,
    today,
    t,
}: {
    schedules: OpeningSchedule[];
    today: string;
    t: Translator;
}) {
    const { locale } = t;
    const { schedules, upcoming } = shownSchedules(all, today);
    return (
        <section
            className="mtn-report__section"
            data-section="regular-hours"
            aria-labelledby="hours-regular-heading"
        >
            <div className="mtn-report__head">
                <div className="mtn-report__title">
                    <h2 id="hours-regular-heading">
                        {t(
                            upcoming && schedules.length
                                ? "hoursPage.upcomingHeading"
                                : "hoursPage.regularHeading"
                        )}
                    </h2>
                </div>
            </div>
            {schedules.length ? (
                <dl className="mtn-hours-page__schedules">
                    {schedules.map(({ schedule, ...dates }, index) => (
                        <div key={index}>
                            <dt>
                                {formatWeekdays(schedule.days, t)}
                                <ScheduleDates dates={dates} t={t} />
                            </dt>
                            <dd>
                                <span aria-hidden="true">
                                    {shortHours(schedule, locale)}
                                </span>
                                <span className="mtn-visually-hidden">
                                    {formatHours(schedule, locale)}
                                </span>
                            </dd>
                        </div>
                    ))}
                </dl>
            ) : (
                <p className="mtn-muted">{t("hoursPage.noRegularHours")}</p>
            )}
        </section>
    );
}

/**
 * Amenities' hours, a card each, under the resort's. Their days read like
 * the resort's: "Monday – Friday", then the hours on a line of their own.
 */
function AmenityHours({
    amenities,
    today,
    t,
}: {
    amenities: Amenity[];
    today: string;
    t: Translator;
}) {
    const { locale } = t;
    const shown = amenities.flatMap((amenity) => {
        if (!amenity.hasHours) return [];
        const { schedules } = shownSchedules(
            amenity.schedules,
            today,
            (schedule) => schedule.inEffect
        );
        return schedules.length ? [{ amenity, schedules }] : [];
    });
    if (!shown.length) return null;
    return (
        <section
            className="mtn-report__section"
            data-section="amenity-hours"
            aria-label={t("hoursPage.amenities")}
        >
            <ul className="mtn-hours-page__amenities">
                {shown.map(({ amenity, schedules }) => (
                    <li key={amenity.id}>
                        <h3>{amenity.name}</h3>
                        <dl>
                            {schedules.map(({ schedule, ...dates }, index) => (
                                <div key={index}>
                                    <dt>
                                        {formatWeekdays(schedule.days, t)}
                                        <ScheduleDates dates={dates} t={t} />
                                    </dt>
                                    <dd>{formatHours(schedule, locale)}</dd>
                                </div>
                            ))}
                        </dl>
                    </li>
                ))}
            </ul>
        </section>
    );
}

/** A shown schedule's start or end, after its days. */
function ScheduleDates({
    dates,
    t,
}: {
    dates: Omit<ShownSchedule, "schedule">;
    t: Translator;
}) {
    const text = scheduleDates(dates, t);
    return text ? <span className="mtn-hours-page__from">{text}</span> : null;
}

// Calendar

/** Closure reasons: short for a calendar day, and in a sentence. */
const CLOSURES: Record<string, { short: MessageKey; summary: MessageKey }> = {
    extreme_cold: {
        short: "closure.short.extremeCold",
        summary: "closure.extremeCold",
    },
    high_winds: {
        short: "closure.short.highWinds",
        summary: "closure.highWinds",
    },
    snow_conditions: {
        short: "closure.short.snowConditions",
        summary: "closure.snowConditions",
    },
    mechanical_issues: {
        short: "closure.short.mechanicalIssues",
        summary: "closure.mechanicalIssues",
    },
};

/**
 * An hour as short as it reads: "9am", "4:30pm". Clocks without AM and PM
 * stay as the locale writes them, e.g. "09:00".
 */
export function formatShortClock(time: string, locale: string): string {
    const match = /^(\d{1,2}):(\d{2})/.exec(time);
    if (!match) return time;
    // Read from its parts, as locales write AM and PM differently: "AM",
    // "a.m." (en-CA), "a. m." (Spanish).
    const parts = new Intl.DateTimeFormat(locale, {
        timeZone: "UTC",
        hour: "numeric",
        minute: "2-digit",
    }).formatToParts(
        Date.UTC(2000, 0, 1, Number(match[1]) % 24, Number(match[2]))
    );
    const period = parts.find((part) => part.type === "dayPeriod");
    if (!period) return formatClock(time, locale);
    const hour = parts.find((part) => part.type === "hour")?.value ?? "";
    const minutes = parts.find((part) => part.type === "minute")?.value;
    const shown = minutes && minutes !== "00" ? `:${minutes}` : "";
    return `${hour}${shown}${shortDayPeriod(period.value)}`;
}

/**
 * The calendar's months, from the current one or the first with a
 * scheduled day, whichever is earlier, to the last, so before the season
 * the months until it show too. It opens on the current month, or before
 * the season on its first, and after it on the last.
 * North American calendars start on Sunday, European ones on Monday.
 */
export function calendarMonths(
    days: CalendarDay[],
    today: string,
    region: Region | null | undefined,
    t: Translator,
    events: Map<string, CalendarEvent[]> = new Map()
): {
    months: CalendarMonth[];
    initial: number;
    weekdays: string[];
    today: string;
} {
    const byDate = new Map(days.map((day) => [day.date, day]));
    const { first, last, opening } = calendarRange(days, today);
    const mondayFirst = region === "eu";
    const { locale } = t;

    const months: CalendarMonth[] = [];
    for (let month = first; month <= last; month = nextMonth(month)) {
        const [year, number] = month.split("-").map(Number) as [number, number];
        const length = new Date(Date.UTC(year, number, 0)).getUTCDate();
        const weekday = new Date(Date.UTC(year, number - 1, 1)).getUTCDay();
        const cells: CalendarCell[] = [];
        for (let date = 1; date <= length; date++) {
            const key = `${month}-${String(date).padStart(2, "0")}`;
            cells.push(
                calendarCell(
                    key,
                    date,
                    byDate.get(key),
                    events.get(key),
                    today,
                    t
                )
            );
        }
        months.push({
            key: month,
            label: new Intl.DateTimeFormat(locale, {
                timeZone: "UTC",
                month: "long",
                year: "numeric",
            }).format(new Date(Date.UTC(year, number - 1, 1))),
            offset: mondayFirst ? (weekday + 6) % 7 : weekday,
            cells,
        });
    }

    const index = months.findIndex((month) => month.key >= opening);
    return {
        months,
        initial: index === -1 ? months.length - 1 : index,
        weekdays: Array.from({ length: 7 }, (_, index) =>
            weekdayName(mondayFirst ? index : (index + 6) % 7, locale, "short")
        ),
        today,
    };
}

/**
 * The months the calendar shows ("YYYY-MM"), and the one it opens on: the
 * current month, or before the season, its first.
 */
function calendarRange(
    days: CalendarDay[],
    today: string
): { first: string; last: string; opening: string } {
    const dates = days.map((day) => day.date).sort();
    const current = today.slice(0, 7);
    const [first, opening] = [current, (dates[0] ?? today).slice(0, 7)].sort();
    return {
        first: first!,
        last: (dates.at(-1) ?? today).slice(0, 7),
        opening: opening!,
    };
}

/** What the calendar needs of an event. */
const CALENDAR_EVENT = {
    title: true,
    slug: true,
    startsAt: true,
    endsAt: true,
    allDay: true,
} as const;

type CalendarEventDoc = Pick<
    EventDoc,
    "title" | "slug" | "startsAt" | "endsAt" | "allDay"
>;

/**
 * The published events that touch the calendar's months. The query reaches
 * past them, since it runs before the resort's time zone is known and the
 * dates are UTC; `eventsByDay()` places them. None when the query fails:
 * the hours still show.
 */
async function calendarEventDocs(
    context: RenderContext,
    days: CalendarDay[]
): Promise<CalendarEventDoc[]> {
    const { first, last } = calendarRange(
        days,
        dayKey(new Date(), context.settings.timezone)
    );
    const [firstYear, firstMonth] = first.split("-").map(Number) as [
        number,
        number,
    ];
    const [lastYear, lastMonth] = last.split("-").map(Number) as [
        number,
        number,
    ];
    // From the month before the first to the 2nd of the month after the last.
    const from = new Date(Date.UTC(firstYear, firstMonth - 2, 1));
    const to = new Date(Date.UTC(lastYear, lastMonth, 2));
    return findPublished<CalendarEventDoc>(context, "events", {
        where: {
            and: [
                { startsAt: { less_than: to.toISOString() } },
                {
                    or: [
                        {
                            startsAt: {
                                greater_than_equal: from.toISOString(),
                            },
                        },
                        { endsAt: { greater_than_equal: from.toISOString() } },
                    ],
                },
            ],
        },
        sort: "startsAt",
        limit: 500,
        select: CALENDAR_EVENT,
    }).catch(() => []);
}

/**
 * Events by the resort-local days they fall on, "YYYY-MM-DD", in the order
 * given. One that runs several days is on each; one that ends at midnight
 * isn't on the day after. Its time says when on the day, or for one of
 * several days, its whole run.
 */
export function eventsByDay(
    events: readonly CalendarEventDoc[],
    timeZone: string | null | undefined,
    locale: string,
    href: (slug: string) => string
): Map<string, CalendarEvent[]> {
    const byDay = new Map<string, CalendarEvent[]>();
    for (const event of events) {
        const startsAt = new Date(event.startsAt);
        const endsAt =
            event.endsAt && new Date(event.endsAt) > startsAt
                ? new Date(event.endsAt)
                : null;
        const start = dayKey(startsAt, timeZone);
        const end = !endsAt
            ? start
            : dayKey(
                  event.allDay ? endsAt : new Date(endsAt.getTime() - 1),
                  timeZone
              );
        const time = (value: Date) => formatTime(value, timeZone, locale);
        const entry: CalendarEvent = {
            title: event.title,
            href: href(event.slug),
            time:
                start !== end
                    ? formatEventDates(event, timeZone, locale)
                    : event.allDay
                      ? undefined
                      : endsAt
                        ? `${time(startsAt)} – ${time(endsAt)}`
                        : time(startsAt),
        };
        // A year at most, so a mistyped end can't fill the calendar.
        for (
            let day = start, count = 0;
            day <= end && count < 366;
            day = nextDay(day), count++
        ) {
            byDay.set(day, [...(byDay.get(day) ?? []), entry]);
        }
    }
    return byDay;
}

function nextDay(day: string): string {
    const date = new Date(`${day}T00:00:00Z`);
    date.setUTCDate(date.getUTCDate() + 1);
    return date.toISOString().slice(0, 10);
}

function nextMonth(month: string): string {
    const [year, number] = month.split("-").map(Number) as [number, number];
    return number === 12
        ? `${year + 1}-01`
        : `${year}-${String(number + 1).padStart(2, "0")}`;
}

function calendarCell(
    date: string,
    day: number,
    data: CalendarDay | undefined,
    events: CalendarEvent[] | undefined,
    today: string,
    t: Translator
): CalendarCell {
    const { locale } = t;
    const status = !data ? "none" : data.open ? "open" : "closed";
    const reason = data?.closure ? CLOSURES[data.closure] : undefined;
    const closure = reason ? t(reason.short) : undefined;
    const hours = data?.open && data.hours ? data.hours : null;
    const summary = !data
        ? t("calendar.noHours")
        : hours
          ? t("hours.open", { hours: formatHours(hours, locale) })
          : data.open
            ? t("calendar.open")
            : t(reason ? reason.summary : "closure.default");
    return {
        date,
        day,
        label: formatDay(date, locale),
        status,
        summary,
        opens: hours ? formatShortClock(hours.opens, locale) : undefined,
        closes: hours ? formatShortClock(hours.closes, locale) : undefined,
        closure,
        event: data?.event ?? undefined,
        events: events?.length ? events : undefined,
        amenities: data?.amenities.length
            ? data.amenities.map((amenity) => ({
                  id: amenity.id,
                  name: amenity.name,
                  hours: amenity.hours
                      ? formatHours(amenity.hours, locale)
                      : t("calendar.closed"),
              }))
            : undefined,
        past: date < today,
    };
}
