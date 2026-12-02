package com.veridoc.system.controller;

import java.util.LinkedHashMap;
import java.util.Map;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import com.veridoc.system.client.SystemConfigException;
import com.veridoc.system.dto.SystemConfigDto;
import com.veridoc.system.service.SystemConfigService;

@RestController
@RequestMapping("/api/system")
public class SystemConfigController {

    private static final Logger log = LoggerFactory.getLogger(SystemConfigController.class);

    private final SystemConfigService systemConfigService;

    public SystemConfigController(SystemConfigService systemConfigService) {
        this.systemConfigService = systemConfigService;
    }

    /** Server-side defaults plus the models the host actually has installed. */
    @GetMapping("/config")
    public ResponseEntity<SystemConfigDto> config() {
        return ResponseEntity.ok(systemConfigService.getConfig());
    }

    @ExceptionHandler(SystemConfigException.class)
    public ResponseEntity<Map<String, Object>> handleAiFailure(SystemConfigException e) {
        log.warn("System config request failed: {}", e.getMessage());
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("error", "AI_SERVICE_ERROR");
        body.put("message", e.getMessage());
        return ResponseEntity.status(HttpStatus.BAD_GATEWAY).body(body);
    }
}
