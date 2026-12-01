package com.marlowefinch.ops;

import java.util.List;

/** Thrown when one or more query parameters are invalid; carries every problem found. */
public class InvalidQueryException extends RuntimeException {

    private final List<String> errors;

    public InvalidQueryException(List<String> errors) {
        super(String.join("; ", errors));
        this.errors = List.copyOf(errors);
    }

    public List<String> errors() {
        return errors;
    }
}
