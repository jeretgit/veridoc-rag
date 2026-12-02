import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { Observable } from 'rxjs';
import { DocumentDto } from '../models/document.model';

@Injectable({ providedIn: 'root' })
export class DocumentService {
  private http = inject(HttpClient);
  private readonly baseUrl = '/api/documents';

  list(): Observable<DocumentDto[]> {
    return this.http.get<DocumentDto[]>(this.baseUrl);
  }

  upload(file: File): Observable<DocumentDto> {
    const form = new FormData();
    form.append('file', file, file.name);
    return this.http.post<DocumentDto>(this.baseUrl, form);
  }

  /** Re-run ingestion using the chunk parameters currently set locally. */
  reingest(id: string, chunkSize?: number, chunkOverlap?: number): Observable<DocumentDto> {
    let params = new HttpParams();
    if (chunkSize != null) {
      params = params.set('chunkSize', chunkSize);
    }
    if (chunkOverlap != null) {
      params = params.set('chunkOverlap', chunkOverlap);
    }
    return this.http.post<DocumentDto>(`${this.baseUrl}/${id}/ingest`, null, { params });
  }

  delete(id: string): Observable<void> {
    return this.http.delete<void>(`${this.baseUrl}/${id}`);
  }
}
