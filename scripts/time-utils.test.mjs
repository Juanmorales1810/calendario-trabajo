// Run: pnpm test
import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
    calcularHoras,
    calculateSalaryEstimate,
    formatDate,
    getDayName,
    jornadaDelDia,
    saldoDelDia,
    saldoToDisplay,
} from '../src/lib/time-utils.ts';

const cfg = { horasJornada: 9, trabajaSabados: true };
const dia = (entrada, salida, entrada2, salida2, jornada) => {
    const t = { entrada, salida, entrada2, salida2 };
    return { ...t, ...calcularHoras(t, jornada) };
};

test('jornada por día de semana', () => {
    assert.equal(jornadaDelDia('2026-12-28', cfg), 540); // lunes
    assert.equal(jornadaDelDia('2026-12-26', cfg), 240); // sábado
    assert.equal(jornadaDelDia('2026-12-26', { ...cfg, trabajaSabados: false }), 0);
    assert.equal(jornadaDelDia('2026-12-27', cfg), 0); // domingo
    assert.equal(getDayName('2026-12-28'), 'lunes');
});

test('saldo del día: suma, resta y dos turnos', () => {
    assert.equal(saldoDelDia(dia('08:00', '18:30', '', '', 540)), 90);
    assert.equal(saldoDelDia(dia('08:00', '15:00', '', '', 540)), -120);
    assert.equal(saldoDelDia(dia('08:00', '12:00', '13:00', '18:00', 540)), 0);
    assert.equal(saldoDelDia(dia('08:00', '10:00', '', '', 0)), 120); // domingo
});

test('turno nocturno cruza la medianoche', () => {
    assert.equal(saldoDelDia(dia('22:00', '07:00', '', '', 480)), 60);
});

test('un día abierto no mueve el saldo', () => {
    assert.equal(saldoDelDia(dia('08:00', '', '', '', 540)), 0);
    assert.equal(saldoDelDia(dia('08:00', '12:00', '13:00', '', 540)), 0);
});

test('formato', () => {
    assert.equal(saldoToDisplay(90), '+1:30');
    assert.equal(saldoToDisplay(-45), '−0:45');
    assert.equal(saldoToDisplay(0), '0:00');
    assert.equal(formatDate(new Date(2026, 0, 5, 23, 30)), '2026-01-05');
});

test('salario: extras solo se pagan al salir del banco', () => {
    const s = calculateSalaryEstimate(176000, 8, 480, 60);
    assert.deepEqual(
        [s.salarioHora, s.salarioBase, s.pagoExtras, s.totalEstimado],
        [1000, 8000, 1000, 9000]
    );
});
