package com.veridoc.system.client;

import java.util.ArrayList;
import java.util.List;
import java.util.Map;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;
import org.springframework.web.client.RestClientResponseException;
import org.springframework.web.client.RestTemplate;

import com.veridoc.system.dto.SystemConfigDto;

/**
 * Calls the Python service's {@code GET /internal/config} and re-keys the
 * snake_case payload into camelCase.
 *
 * Shares {@code aiServiceRestTemplate} with the ingest and chat clients so the
 * HTTP/1.1 pinning applies here as well.
 */
@Component
public class SystemConfigClient {

    private static final Logger log = LoggerFactory.getLogger(SystemConfigClient.class);

    private final RestTemplate restTemplate;
    private final String baseUrl;

    public SystemConfigClient(
            @Qualifier("aiServiceRestTemplate") RestTemplate restTemplate,
            @Value("${ai.service.url:http://localhost:8000}") String baseUrl
    ) {
        this.restTemplate = restTemplate;
        this.baseUrl = baseUrl.endsWith("/")
                ? baseUrl.substring(0, baseUrl.length() - 1)
                : baseUrl;
    }

    @SuppressWarnings("unchecked")
    public SystemConfigDto fetchConfig() {
        String url = baseUrl + "/internal/config";

        try {
            Map<String, Object> body = restTemplate.getForObject(url, Map.class);
            if (body == null) {
                throw new SystemConfigException("AI service returned an empty config response");
            }
            return mapResponse(body);

        } catch (RestClientResponseException e) {
            log.warn("AI config rejected (HTTP {}): {}", e.getStatusCode().value(),
                    e.getResponseBodyAsString());
            throw new SystemConfigException(
                    "AI service returned HTTP " + e.getStatusCode().value(), e);
        } catch (SystemConfigException e) {
            throw e;
        } catch (Exception e) {
            log.error("Fetching AI config failed: {}", e.getMessage());
            throw new SystemConfigException(
                    "AI service call failed: " + e.getClass().getSimpleName()
                            + ": " + e.getMessage(),
                    e);
        }
    }

    private SystemConfigDto mapResponse(Map<String, Object> body) {
        return new SystemConfigDto(
                asString(body.get("llm_provider")),
                asString(body.get("chat_model")),
                asString(body.get("embedding_model")),
                asInteger(body.get("top_k")),
                asDouble(body.get("min_similarity_score")),
                asInteger(body.get("chunk_size")),
                asInteger(body.get("chunk_overlap")),
                asStringList(body.get("available_models"))
        );
    }

    private static String asString(Object value) {
        return value == null ? null : value.toString();
    }

    private static Integer asInteger(Object value) {
        if (value instanceof Number number) {
            return number.intValue();
        }
        return null;
    }

    private static Double asDouble(Object value) {
        if (value instanceof Number number) {
            return number.doubleValue();
        }
        if (value instanceof String text) {
            try {
                return Double.valueOf(text);
            } catch (NumberFormatException ignored) {
                return null;
            }
        }
        return null;
    }

    private static List<String> asStringList(Object value) {
        // An absent or malformed list must not blow up the settings panel.
        if (!(value instanceof List<?> list)) {
            return List.of();
        }
        List<String> result = new ArrayList<>(list.size());
        for (Object item : list) {
            if (item != null) {
                result.add(item.toString());
            }
        }
        return result;
    }
}
