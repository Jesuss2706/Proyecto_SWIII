import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting, HttpTestingController } from '@angular/common/http/testing';
import { MonitoringService } from './monitoring.service';
import { environment } from '../../../environments/environment';

describe('MonitoringService', () => {
  let service: MonitoringService;
  let httpMock: HttpTestingController;
  const base = `${environment.apiUrl}/monitoring`;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    service = TestBed.inject(MonitoringService);
    httpMock = TestBed.inject(HttpTestingController);
  });

  afterEach(() => httpMock.verify());

  it('overview hace GET a /monitoring/overview', () => {
    service.overview().subscribe();
    const req = httpMock.expectOne(`${base}/overview`);
    expect(req.request.method).toBe('GET');
    req.flush({});
  });

  it('loginEvents envía days y max como parámetros', () => {
    service.loginEvents(30, 100).subscribe();
    const req = httpMock.expectOne((r) => r.url === `${base}/login-events`);
    expect(req.request.params.get('days')).toBe('30');
    expect(req.request.params.get('max')).toBe('100');
    req.flush({});
  });

  it('loginEvents usa 7 días por defecto', () => {
    service.loginEvents().subscribe();
    const req = httpMock.expectOne((r) => r.url === `${base}/login-events`);
    expect(req.request.params.get('days')).toBe('7');
    req.flush({});
  });
});
