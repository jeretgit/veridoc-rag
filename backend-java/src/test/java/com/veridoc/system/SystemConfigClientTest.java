package com.veridoc.system;

import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpStatus;
import org.springframework.web.client.HttpServerErrorException;
import org.springframework.web.client.ResourceAccessException;
import org.springframework.web.client.RestTemplate;

import com.veridoc.system.client.SystemConfigClient;
import com.veridoc.system.client.SystemConfigException;
import com.veridoc.system.dto.SystemConfigDto;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.*;

/** Verifies the snake_case -> camelCase mapping of the config endpoint. */
class SystemConfigClientTest {

    private RestTemplate restTemplate;
    private SystemConfigClient client;

    @BeforeEach
    void setUp() {
        restTemplate = mock(RestTemplate.class);
        client = new SystemConfigClient(restTemplate, "http://ai-service-python:8000/");
    }

    private Map<String, Object> fullPayload() {
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("llm_provider", "ollama");
        body.put("chat_model", "llama3.1:8b");
        body.put("embedding_model", "nomic-embed-text");
        body.put("top_k", 5);
        body.put("min_similarity_score", 0.35);
        body.put("chunk_size", 600);
        body.put("chunk_overlap", 100);
        body.put("available_models", List.of("llama3.1:8b", "mistral:7b"));
        return body;
    }

    @Test
    @SuppressWarnings("unchecked")
    void mapsSnakeCaseConfigToCamelCaseDto() {
        when(restTemplate.getForObject(any(String.class), eq(Map.class)))
                .thenReturn(fullPayload());

        SystemConfigDto config = client.fetchConfig();

        assertEquals("ollama", config.llmProvider());
        assertEquals("llama3.1:8b", config.chatModel());
        assertEquals("nomic-embed-text", config.embeddingModel());
        assertEquals(5, config.topK());
        assertEquals(0.35, config.minSimilarityScore(), 1e-9);
        assertEquals(600, config.chunkSize());
        assertEquals(100, config.chunkOverlap());
        assertEquals(List.of("llama3.1:8b", "mistral:7b"), config.availableModels());
    }

    @Test
    @SuppressWarnings("unchecked")
    void trailingSlashOnBaseUrlDoesNotDoubleUp() {
        when(restTemplate.getForObject(any(String.class), eq(Map.class)))
                .thenReturn(fullPayload());

        client.fetchConfig();

        verify(restTemplate).getForObject(
                eq("http://ai-service-python:8000/internal/config"), eq(Map.class));
    }

    @Test
    @SuppressWarnings("unchecked")
    void missingAvailableModelsBecomesEmptyList() {
        Map<String, Object> body = fullPayload();
        body.remove("available_models");

        when(restTemplate.getForObject(any(String.class), eq(Map.class)))
                .thenReturn(body);

        assertTrue(client.fetchConfig().availableModels().isEmpty());
    }

    @Test
    @SuppressWarnings("unchecked")
    void malformedAvailableModelsBecomesEmptyList() {
        Map<String, Object> body = fullPayload();
        body.put("available_models", "not-a-list");

        when(restTemplate.getForObject(any(String.class), eq(Map.class)))
                .thenReturn(body);

        assertTrue(client.fetchConfig().availableModels().isEmpty());
    }

    @Test
    @SuppressWarnings("unchecked")
    void upstreamHttpErrorBecomesSystemConfigException() {
        when(restTemplate.getForObject(any(String.class), eq(Map.class)))
                .thenThrow(new HttpServerErrorException(HttpStatus.BAD_GATEWAY));

        SystemConfigException ex = assertThrows(
                SystemConfigException.class, () -> client.fetchConfig());

        assertTrue(ex.getMessage().contains("502"));
    }

    @Test
    @SuppressWarnings("unchecked")
    void unreachableServiceBecomesSystemConfigException() {
        when(restTemplate.getForObject(any(String.class), eq(Map.class)))
                .thenThrow(new ResourceAccessException("Connection refused"));

        SystemConfigException ex = assertThrows(
                SystemConfigException.class, () -> client.fetchConfig());

        assertTrue(ex.getMessage().contains("Connection refused"));
    }
}
