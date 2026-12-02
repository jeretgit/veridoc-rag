package com.veridoc.system.client;

/** Raised when the AI service cannot supply its configuration. */
public class SystemConfigException extends RuntimeException {

    public SystemConfigException(String message) {
        super(message);
    }

    public SystemConfigException(String message, Throwable cause) {
        super(message, cause);
    }
}
