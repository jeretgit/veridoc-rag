package com.veridoc.health;

import java.time.Duration;
import java.util.Map;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.web.client.RestTemplateBuilder;
import org.springframework.stereotype.Component;
import org.springframework.web.client.RestTemplate;

/**
 * Fetches the Python service's real {@code /health} probe with short timeouts.
 */
@Component
public class AiHealthClient {

    private final RestTemplate restTemplate;
    private final String baseUrl;

    public AiHealthClient(
            RestTemplateBuilder builder,
            @Value("${ai.service.url:http://localhost:8000}") String baseUrl
    ) {
        this.restTemplate = builder
                .connectTimeout(Duration.ofSeconds(3))
                .readTimeout(Duration.ofSeconds(4))
                .build();
        this.baseUrl = baseUrl.endsWith("/")
                ? baseUrl.substring(0, baseUrl.length() - 1)
                : baseUrl;
    }

    public record Snapshot(
            String status,
            String llmProvider,
            String ollamaStatus,
            boolean embeddingModelReady,
            String ollamaError
    ) {}

    @SuppressWarnings("unchecked")
    public Snapshot fetch() {
        var response = restTemplate.getForEntity(baseUrl + "/health", Map.class);
        Map<String, Object> body = response.getBody();
        if (!response.getStatusCode().is2xxSuccessful() || body == null) {
            throw new IllegalStateException("AI service returned an empty health response");
        }

        return new Snapshot(
                stringValue(body.get("status"), "unknown"),
                stringValue(firstPresent(body, "llm_provider", "llmProvider"), "unknown"),
                stringValue(firstPresent(body, "ollamaStatus", "ollama_status"), "unknown"),
                Boolean.TRUE.equals(
                        firstPresent(body, "embeddingModelReady", "embedding_model_ready")
                ),
                stringValueOrNull(firstPresent(body, "ollamaError", "ollama_error"))
        );
    }

    private static Object firstPresent(Map<String, Object> body, String primary, String fallback) {
        Object value = body.get(primary);
        return value != null ? value : body.get(fallback);
    }

    private static String stringValue(Object value, String fallback) {
        return value == null || value.toString().isBlank()
                ? fallback
                : value.toString();
    }

    private static String stringValueOrNull(Object value) {
        return value == null || value.toString().isBlank()
                ? null
                : value.toString();
    }
}
