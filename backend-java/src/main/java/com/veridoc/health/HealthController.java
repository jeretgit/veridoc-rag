package com.veridoc.health;

import java.util.LinkedHashMap;
import java.util.Map;

import javax.sql.DataSource;

import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api")
public class HealthController {

    private final DataSource dataSource;
    private final AiHealthClient aiHealthClient;

    public HealthController(DataSource dataSource, AiHealthClient aiHealthClient) {
        this.dataSource = dataSource;
        this.aiHealthClient = aiHealthClient;
    }

    @GetMapping("/health")
    public Map<String, Object> health() {
        Map<String, Object> result = new LinkedHashMap<>();
        result.put("backend", "up");
        result.put("database", checkDatabase());

        AiHealthClient.Snapshot ai = checkAiService();
        result.put("aiService", ai.status());
        result.put("llmProvider", ai.llmProvider());
        result.put("ollamaStatus", ai.ollamaStatus());
        result.put("embeddingModelReady", ai.embeddingModelReady());
        if (ai.ollamaError() != null && !ai.ollamaError().isBlank()) {
            result.put("ollamaError", ai.ollamaError());
        }

        return result;
    }

    private String checkDatabase() {
        try (var conn = dataSource.getConnection()) {
            return conn.isValid(3) ? "up" : "down";
        } catch (Exception e) {
            return "down: " + e.getMessage();
        }
    }

    private AiHealthClient.Snapshot checkAiService() {
        try {
            return aiHealthClient.fetch();
        } catch (Exception e) {
            String reason = e.getMessage() != null
                    ? e.getMessage()
                    : e.getClass().getSimpleName();
            return new AiHealthClient.Snapshot(
                    "down",
                    "unknown",
                    "unknown",
                    false,
                    "AI service unreachable: " + reason
            );
        }
    }
}
