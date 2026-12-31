package com.veridoc.health;

import java.sql.Connection;

import javax.sql.DataSource;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.WebMvcTest;
import org.springframework.boot.test.mock.mockito.MockBean;
import org.springframework.test.web.servlet.MockMvc;

import static org.hamcrest.Matchers.containsString;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

@WebMvcTest(HealthController.class)
class HealthControllerTest {

    @Autowired
    private MockMvc mockMvc;

    @MockBean
    private DataSource dataSource;

    @MockBean
    private AiHealthClient aiHealthClient;

    private void mockDatabaseUp() throws Exception {
        Connection mockConn = mock(Connection.class);
        when(mockConn.isValid(3)).thenReturn(true);
        when(dataSource.getConnection()).thenReturn(mockConn);
    }

    @Test
    void healthEndpointPassesThroughReadyOllama() throws Exception {
        mockDatabaseUp();
        when(aiHealthClient.fetch()).thenReturn(
                new AiHealthClient.Snapshot("ok", "ollama", "up", true, null)
        );

        mockMvc.perform(get("/api/health"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.backend").value("up"))
                .andExpect(jsonPath("$.database").value("up"))
                .andExpect(jsonPath("$.aiService").value("ok"))
                .andExpect(jsonPath("$.llmProvider").value("ollama"))
                .andExpect(jsonPath("$.ollamaStatus").value("up"))
                .andExpect(jsonPath("$.embeddingModelReady").value(true))
                .andExpect(jsonPath("$.ollamaError").doesNotExist());
    }

    @Test
    void healthEndpointPassesThroughMissingEmbeddingModel() throws Exception {
        mockDatabaseUp();
        when(aiHealthClient.fetch()).thenReturn(
                new AiHealthClient.Snapshot(
                        "degraded",
                        "ollama",
                        "up",
                        false,
                        "Embedding model 'nomic-embed-text' is not installed in Ollama"
                )
        );

        mockMvc.perform(get("/api/health"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.aiService").value("degraded"))
                .andExpect(jsonPath("$.ollamaStatus").value("up"))
                .andExpect(jsonPath("$.embeddingModelReady").value(false))
                .andExpect(jsonPath("$.ollamaError")
                        .value("Embedding model 'nomic-embed-text' is not installed in Ollama"));
    }

    @Test
    void healthEndpointReportsDownWhenAiServiceIsUnreachable() throws Exception {
        mockDatabaseUp();
        when(aiHealthClient.fetch()).thenThrow(
                new RuntimeException("Connection refused to ai-service-python")
        );

        mockMvc.perform(get("/api/health"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.backend").value("up"))
                .andExpect(jsonPath("$.database").value("up"))
                .andExpect(jsonPath("$.aiService").value("down"))
                .andExpect(jsonPath("$.llmProvider").value("unknown"))
                .andExpect(jsonPath("$.ollamaStatus").value("unknown"))
                .andExpect(jsonPath("$.embeddingModelReady").value(false))
                .andExpect(jsonPath("$.ollamaError")
                        .value(containsString("AI service unreachable")));
    }
}
