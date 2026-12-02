package com.veridoc.system.dto;

import java.util.List;

/**
 * Local defaults and discoverable models, as surfaced to the browser.
 *
 * Mirrors the Python service's {@code GET /internal/config} payload but uses
 * camelCase so the Angular client can bind to it directly.
 */
public record SystemConfigDto(
        String llmProvider,
        String chatModel,
        String embeddingModel,
        Integer topK,
        Double minSimilarityScore,
        Integer chunkSize,
        Integer chunkOverlap,
        List<String> availableModels
) {
}
