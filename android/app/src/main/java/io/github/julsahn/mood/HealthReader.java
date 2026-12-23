package io.github.julsahn.mood;

import android.content.Context;
import android.content.pm.PackageManager;
import android.health.connect.HealthConnectException;
import android.health.connect.HealthConnectManager;
import android.health.connect.HealthPermissions;
import android.health.connect.ReadRecordsRequestUsingFilters;
import android.health.connect.ReadRecordsResponse;
import android.health.connect.TimeInstantRangeFilter;
import android.health.connect.datatypes.BloodPressureRecord;
import android.health.connect.datatypes.Record;
import android.health.connect.datatypes.SleepSessionRecord;
import android.os.OutcomeReceiver;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.function.Consumer;

/** Health Connect에서 최근 30일의 혈압과 수면을 읽어 JSON으로 만든다. 계산은 health.js에서 한다. */
final class HealthReader {
    static final String[] PERMISSIONS = {HealthPermissions.READ_BLOOD_PRESSURE, HealthPermissions.READ_SLEEP};
    private static final Duration PERIOD = Duration.ofDays(30);

    private final Context context;
    private final HealthConnectManager manager;

    HealthReader(Context context) {
        this.context = context;
        this.manager = context.getSystemService(HealthConnectManager.class);
    }

    boolean available() {
        return manager != null;
    }

    boolean granted(String permission) {
        return context.checkSelfPermission(permission) == PackageManager.PERMISSION_GRANTED;
    }

    /** done은 메인 스레드에서 한 번 불린다. */
    void read(Consumer<JSONObject> done) {
        boolean bp = granted(HealthPermissions.READ_BLOOD_PRESSURE);
        boolean sleep = granted(HealthPermissions.READ_SLEEP);
        if (!bp && !sleep) {
            done.accept(error("permission"));
            return;
        }
        Instant to = Instant.now();
        Instant from = to.minus(PERIOD);
        Consumer<Exception> failed = e -> done.accept(error(String.valueOf(e.getMessage())));
        readIf(bp, BloodPressureRecord.class, from, to, pressures ->
                readIf(sleep, SleepSessionRecord.class, from, to, sessions -> {
                    try {
                        done.accept(new JSONObject()
                                .put("from", from.toEpochMilli())
                                .put("bpGranted", bp)
                                .put("sleepGranted", sleep)
                                .put("bp", pressures(pressures))
                                .put("sleep", sessions(sessions)));
                    } catch (JSONException e) {
                        failed.accept(e);
                    }
                }, failed), failed);
    }

    static JSONObject error(String message) {
        try {
            return new JSONObject().put("error", message);
        } catch (JSONException e) {
            throw new IllegalStateException(e);
        }
    }

    private <T extends Record> void readIf(boolean allowed, Class<T> type, Instant from, Instant to,
            Consumer<List<T>> done, Consumer<Exception> failed) {
        if (allowed) readPage(type, from, to, -1, new ArrayList<>(), done, failed);
        else done.accept(List.of());
    }

    private <T extends Record> void readPage(Class<T> type, Instant from, Instant to, long page, List<T> found,
            Consumer<List<T>> done, Consumer<Exception> failed) {
        ReadRecordsRequestUsingFilters.Builder<T> request = new ReadRecordsRequestUsingFilters.Builder<>(type)
                .setTimeRangeFilter(new TimeInstantRangeFilter.Builder().setStartTime(from).setEndTime(to).build())
                .setPageSize(1000);
        if (page != -1) request.setPageToken(page);
        try {
            manager.readRecords(request.build(), context.getMainExecutor(),
                    new OutcomeReceiver<ReadRecordsResponse<T>, HealthConnectException>() {
                        @Override
                        public void onResult(ReadRecordsResponse<T> response) {
                            found.addAll(response.getRecords());
                            long next = response.getNextPageToken();
                            if (next == -1) done.accept(found);
                            else readPage(type, from, to, next, found, done, failed);
                        }

                        @Override
                        public void onError(HealthConnectException e) {
                            failed.accept(e);
                        }
                    });
        } catch (RuntimeException e) {
            failed.accept(e);
        }
    }

    private static JSONArray pressures(List<BloodPressureRecord> records) throws JSONException {
        JSONArray list = new JSONArray();
        for (BloodPressureRecord r : records) {
            list.put(new JSONObject()
                    .put("id", r.getMetadata().getId())
                    .put("time", r.getTime().toEpochMilli())
                    .put("sys", r.getSystolic().getInMillimetersOfMercury())
                    .put("dia", r.getDiastolic().getInMillimetersOfMercury()));
        }
        return list;
    }

    private static JSONArray sessions(List<SleepSessionRecord> records) throws JSONException {
        JSONArray list = new JSONArray();
        for (SleepSessionRecord r : records) {
            JSONArray awake = new JSONArray();
            for (SleepSessionRecord.Stage stage : r.getStages()) {
                int type = stage.getType();
                if (type == SleepSessionRecord.StageType.STAGE_TYPE_AWAKE
                        || type == SleepSessionRecord.StageType.STAGE_TYPE_AWAKE_IN_BED
                        || type == SleepSessionRecord.StageType.STAGE_TYPE_AWAKE_OUT_OF_BED) {
                    awake.put(new JSONArray()
                            .put(stage.getStartTime().toEpochMilli())
                            .put(stage.getEndTime().toEpochMilli()));
                }
            }
            list.put(new JSONObject()
                    .put("start", r.getStartTime().toEpochMilli())
                    .put("end", r.getEndTime().toEpochMilli())
                    .put("awake", awake));
        }
        return list;
    }
}
