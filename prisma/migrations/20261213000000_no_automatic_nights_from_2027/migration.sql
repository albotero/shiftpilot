-- Desde el 2027-01-01 los días TURNO de Soma ya no incluyen jornada NOCHE automática.
-- Elimina solo las noches automáticas intactas desde esa fecha; conserva las de 2026
-- y anteriores, y cualquier noche con ajuste manual, cobertura, nota, anestesiólogo
-- o recordatorio.
DELETE FROM "Shift" s
WHERE s."period" = 'NOCHE'
  AND s."status" = 'NOCHE'
  AND s."date" >= DATE '2027-01-01'
  AND s."manualOverride" = false
  AND s."notes" IS NULL
  AND s."anesthesiologist" IS NULL
  AND s."reminderEnabled" = false
  AND s."workId" IN (SELECT w."id" FROM "Work" w WHERE w."name" = 'Soma')
  AND NOT EXISTS (SELECT 1 FROM "ShiftCoverage" c WHERE c."shiftId" = s."id");
