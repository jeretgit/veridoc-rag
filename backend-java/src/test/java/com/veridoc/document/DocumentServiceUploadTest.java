package com.veridoc.document;

import java.nio.file.Files;
import java.nio.file.Path;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.mockito.ArgumentCaptor;
import org.springframework.mock.web.MockMultipartFile;

import com.veridoc.document.client.AiServiceClient;
import com.veridoc.document.dto.DocumentDto;
import com.veridoc.document.entity.DocumentEntity;
import com.veridoc.document.repository.DocumentRepository;
import com.veridoc.document.service.DocumentService;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.isNull;
import static org.mockito.Mockito.*;

/**
 * Covers extension validation and stored-path preservation for every
 * supported upload format, independent of the controller layer.
 */
class DocumentServiceUploadTest {

    @TempDir
    Path uploadDir;

    private DocumentRepository repository;
    private AiServiceClient aiServiceClient;
    private DocumentService service;

    @BeforeEach
    void setUp() {
        repository = mock(DocumentRepository.class);
        aiServiceClient = mock(AiServiceClient.class);

        when(repository.save(any(DocumentEntity.class)))
                .thenAnswer(invocation -> invocation.getArgument(0));
        when(aiServiceClient.ingest(any(), any(), isNull(), isNull()))
                .thenReturn(new AiServiceClient.IngestResult(2, 5));

        service = new DocumentService(repository, aiServiceClient, uploadDir.toString());
    }

    @Test
    void uploadAcceptsDocxWithOctetStreamMime() throws Exception {
        MockMultipartFile file = new MockMultipartFile(
                "file", "Guide.DOCX", "application/octet-stream", "docx bytes".getBytes()
        );

        DocumentDto dto = service.upload(file);

        assertEquals("Guide.DOCX", dto.fileName());
        assertEquals(DocumentService.STATUS_READY, dto.status());
        assertEquals(
                "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
                dto.contentType()
        );
        assertStoredExtension(".docx");
    }

    @Test
    void uploadAcceptsMarkdownWithNullMime() throws Exception {
        MockMultipartFile file = new MockMultipartFile(
                "file", "notes.md", null, "# Notes".getBytes()
        );

        DocumentDto dto = service.upload(file);

        assertEquals("notes.md", dto.fileName());
        assertEquals(DocumentService.STATUS_READY, dto.status());
        assertEquals("text/markdown", dto.contentType());
        assertStoredExtension(".md");
    }

    @Test
    void uploadAcceptsTextWithOctetStreamMime() throws Exception {
        MockMultipartFile file = new MockMultipartFile(
                "file", "notes.TXT", "application/octet-stream", "plain text".getBytes()
        );

        DocumentDto dto = service.upload(file);

        assertEquals("notes.TXT", dto.fileName());
        assertEquals(DocumentService.STATUS_READY, dto.status());
        assertEquals("text/plain", dto.contentType());
        assertStoredExtension(".txt");
    }

    @Test
    void uploadAcceptsValidPdfAndKeepsPdfExtension() throws Exception {
        MockMultipartFile file = new MockMultipartFile(
                "file", "REPORT.PDF", "application/pdf", "%PDF-1.7\ncontent".getBytes()
        );

        DocumentDto dto = service.upload(file);

        assertEquals("REPORT.PDF", dto.fileName());
        assertEquals(DocumentService.STATUS_READY, dto.status());
        assertEquals("application/pdf", dto.contentType());
        assertStoredExtension(".pdf");
    }

    @Test
    void uploadRejectsUnsupportedExtensionBeforeSaving() {
        MockMultipartFile file = new MockMultipartFile(
                "file", "sheet.xlsx", "application/octet-stream", "data".getBytes()
        );

        IllegalArgumentException error = assertThrows(
                IllegalArgumentException.class,
                () -> service.upload(file)
        );

        assertTrue(error.getMessage().contains(".pdf, .docx, .md, .txt"));
        verify(repository, never()).save(any());
        verifyNoInteractions(aiServiceClient);
    }

    @Test
    void uploadRejectsPdfWithoutMagicHeader() {
        MockMultipartFile file = new MockMultipartFile(
                "file", "fake.pdf", "application/pdf", "not a pdf".getBytes()
        );

        IllegalArgumentException error = assertThrows(
                IllegalArgumentException.class,
                () -> service.upload(file)
        );

        assertEquals("File does not have a valid PDF header", error.getMessage());
        verify(repository, never()).save(any());
        verifyNoInteractions(aiServiceClient);
    }

    private void assertStoredExtension(String extension) throws Exception {
        ArgumentCaptor<DocumentEntity> captor = ArgumentCaptor.forClass(DocumentEntity.class);
        verify(repository, atLeastOnce()).save(captor.capture());

        DocumentEntity stored = captor.getAllValues().get(0);
        assertTrue(stored.getStoredPath().endsWith(extension));
        assertTrue(Files.exists(Path.of(stored.getStoredPath())));
    }
}
