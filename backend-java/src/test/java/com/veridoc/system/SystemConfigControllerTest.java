package com.veridoc.system;

import java.util.List;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.WebMvcTest;
import org.springframework.boot.test.mock.mockito.MockBean;
import org.springframework.test.web.servlet.MockMvc;

import com.veridoc.system.client.SystemConfigException;
import com.veridoc.system.controller.SystemConfigController;
import com.veridoc.system.dto.SystemConfigDto;
import com.veridoc.system.service.SystemConfigService;

import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

@WebMvcTest(SystemConfigController.class)
class SystemConfigControllerTest {

    @Autowired
    private MockMvc mockMvc;

    @MockBean
    private SystemConfigService systemConfigService;

    @Test
    void returnsCamelCaseConfigWithAvailableModels() throws Exception {
        when(systemConfigService.getConfig()).thenReturn(new SystemConfigDto(
                "ollama",
                "llama3.1:8b",
                "nomic-embed-text",
                5,
                0.35,
                600,
                100,
                List.of("llama3.1:8b", "mistral:7b")
        ));

        mockMvc.perform(get("/api/system/config"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.llmProvider").value("ollama"))
                .andExpect(jsonPath("$.chatModel").value("llama3.1:8b"))
                .andExpect(jsonPath("$.embeddingModel").value("nomic-embed-text"))
                .andExpect(jsonPath("$.topK").value(5))
                .andExpect(jsonPath("$.minSimilarityScore").value(0.35))
                .andExpect(jsonPath("$.chunkSize").value(600))
                .andExpect(jsonPath("$.chunkOverlap").value(100))
                .andExpect(jsonPath("$.availableModels[0]").value("llama3.1:8b"))
                .andExpect(jsonPath("$.availableModels[1]").value("mistral:7b"));
    }

    @Test
    void emptyModelListIsStill200() throws Exception {
        when(systemConfigService.getConfig()).thenReturn(new SystemConfigDto(
                "ollama", "llama3.1:8b", "nomic-embed-text", 5, 0.35, 600, 100, List.of()));

        mockMvc.perform(get("/api/system/config"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.availableModels").isEmpty());
    }

    @Test
    void aiServiceFailureReturns502() throws Exception {
        when(systemConfigService.getConfig()).thenThrow(
                new SystemConfigException("AI service call failed: Connection refused"));

        mockMvc.perform(get("/api/system/config"))
                .andExpect(status().isBadGateway())
                .andExpect(jsonPath("$.error").value("AI_SERVICE_ERROR"))
                .andExpect(jsonPath("$.message").value("AI service call failed: Connection refused"));
    }
}
