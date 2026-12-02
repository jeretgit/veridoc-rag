package com.veridoc.system.service;

import org.springframework.stereotype.Service;

import com.veridoc.system.client.SystemConfigClient;
import com.veridoc.system.dto.SystemConfigDto;

@Service
public class SystemConfigService {

    private final SystemConfigClient client;

    public SystemConfigService(SystemConfigClient client) {
        this.client = client;
    }

    public SystemConfigDto getConfig() {
        return client.fetchConfig();
    }
}
