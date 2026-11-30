import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ReporteCitasComponent } from './reporte-citas.component';

describe('ReporteCitasComponent', () => {
  let component: ReporteCitasComponent;
  let fixture: ComponentFixture<ReporteCitasComponent>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [ReporteCitasComponent],
    }).compileComponents();

    fixture = TestBed.createComponent(ReporteCitasComponent);
    component = fixture.componentInstance;
    await fixture.whenStable();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });
});
