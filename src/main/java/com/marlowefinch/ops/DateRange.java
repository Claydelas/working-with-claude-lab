package com.marlowefinch.ops;

import java.time.Clock;
import java.time.LocalDate;
import java.time.format.DateTimeParseException;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.List;

/**
 * A closed date range for the query endpoints, plus the shared query-parameter checks (TODO-232).
 *
 * Both bounds default to "the last 30 days ending today". Invalid input is collected and
 * thrown as one {@link InvalidQueryException}, which {@link ApiExceptionHandler} maps to 400.
 */
public record DateRange(LocalDate from, LocalDate to) {

    public static final int DEFAULT_DAYS = 30;
    /** Maximum value of {@code DAYS.between(from, to)}. */
    public static final int MAX_SPAN_DAYS = 366;
    public static final int MIN_LIMIT = 1;
    public static final int MAX_LIMIT = 500;

    /** A resolved range together with a validated row limit. */
    public record Limited(DateRange range, int limit) {}

    public static DateRange resolve(String from, String to, Clock clock) {
        List<String> errors = new ArrayList<>();
        DateRange range = resolve(from, to, clock, errors);
        throwIfAny(errors);
        return range;
    }

    public static Limited resolve(String from, String to, String limit, int defaultLimit, Clock clock) {
        List<String> errors = new ArrayList<>();
        DateRange range = resolve(from, to, clock, errors);
        int parsedLimit = parseLimit(limit, defaultLimit, errors);
        throwIfAny(errors);
        return new Limited(range, parsedLimit);
    }

    private static DateRange resolve(String from, String to, Clock clock, List<String> errors) {
        LocalDate today = LocalDate.now(clock);
        LocalDate end = isMissing(to) ? today : parseDate("to", to, errors);
        LocalDate start = isMissing(from) ? today.minusDays(DEFAULT_DAYS) : parseDate("from", from, errors);
        if (start != null && end != null) {
            if (start.isAfter(end)) {
                errors.add("from must be on or before to");
            } else if (ChronoUnit.DAYS.between(start, end) > MAX_SPAN_DAYS) {
                errors.add("range must span at most " + MAX_SPAN_DAYS + " days");
            }
        }
        return new DateRange(start, end);
    }

    private static LocalDate parseDate(String name, String value, List<String> errors) {
        try {
            return LocalDate.parse(value.trim());
        } catch (DateTimeParseException e) {
            errors.add(name + " must be an ISO date (YYYY-MM-DD)");
            return null;
        }
    }

    private static int parseLimit(String value, int defaultLimit, List<String> errors) {
        if (isMissing(value)) {
            return defaultLimit;
        }
        try {
            int n = Integer.parseInt(value.trim());
            if (n >= MIN_LIMIT && n <= MAX_LIMIT) {
                return n;
            }
        } catch (NumberFormatException e) {
            // fall through
        }
        errors.add("limit must be an integer between " + MIN_LIMIT + " and " + MAX_LIMIT);
        return defaultLimit;
    }

    private static boolean isMissing(String value) {
        return value == null || value.isBlank();
    }

    private static void throwIfAny(List<String> errors) {
        if (!errors.isEmpty()) {
            throw new InvalidQueryException(errors);
        }
    }
}
