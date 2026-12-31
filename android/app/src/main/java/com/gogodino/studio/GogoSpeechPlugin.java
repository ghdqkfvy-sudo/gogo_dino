package com.gogodino.studio;

import android.Manifest;
import android.content.Intent;
import android.os.Bundle;
import android.speech.RecognitionListener;
import android.speech.RecognizerIntent;
import android.speech.SpeechRecognizer;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;
import java.util.ArrayList;

// 공부모드 "말하기"의 실제 발음 확인: 안드로이드 음성 인식기로 한 번 듣고, 들린 말 후보들을 돌려줍니다.
// listen()은 실패해도 reject하지 않고 { matches:[], error:"..." } 로 끝나며, 듣는 동안 "ready"(말해도 됨)와
// "partial"(말하는 도중의 중간 결과) 이벤트를 보냅니다. SpeechRecognizer는 메인 스레드에서만 쓸 수 있습니다.
@CapacitorPlugin(
    name = "GogoSpeech",
    permissions = { @Permission(alias = "microphone", strings = { Manifest.permission.RECORD_AUDIO }) }
)
public class GogoSpeechPlugin extends Plugin {
  private SpeechRecognizer recognizer;
  private PluginCall active;

  @PluginMethod
  public void available(PluginCall call) {
    JSObject r = new JSObject();
    r.put("available", SpeechRecognizer.isRecognitionAvailable(getContext()));
    call.resolve(r);
  }

  @PluginMethod
  public void listen(PluginCall call) {
    if (getPermissionState("microphone") != PermissionState.GRANTED) {
      requestPermissionForAlias("microphone", call, "onMicPermission");
      return;
    }
    getActivity().runOnUiThread(() -> begin(call));
  }

  @PermissionCallback
  private void onMicPermission(PluginCall call) {
    if (getPermissionState("microphone") == PermissionState.GRANTED) {
      getActivity().runOnUiThread(() -> begin(call));
    } else {
      call.resolve(result(null, "not-allowed"));
    }
  }

  @PluginMethod
  public void cancel(PluginCall call) {
    getActivity().runOnUiThread(() -> {
      finish(null, "aborted");
      call.resolve();
    });
  }

  @Override
  protected void handleOnPause() {
    super.handleOnPause();
    finish(null, "aborted");
  }

  @Override
  protected void handleOnDestroy() {
    finish(null, "aborted");
    super.handleOnDestroy();
  }

  private void begin(PluginCall call) {
    finish(null, "aborted"); // 이전에 듣던 것이 있으면 먼저 끝냄
    if (!SpeechRecognizer.isRecognitionAvailable(getContext())) {
      call.resolve(result(null, "unavailable"));
      return;
    }
    active = call;
    try {
      recognizer = SpeechRecognizer.createSpeechRecognizer(getContext());
      recognizer.setRecognitionListener(new Listener(call));
      Intent i = new Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH);
      i.putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_WEB_SEARCH); // 짧은 말에 맞는 모델
      i.putExtra(RecognizerIntent.EXTRA_LANGUAGE, call.getString("lang", "ko-KR"));
      i.putExtra(RecognizerIntent.EXTRA_CALLING_PACKAGE, getContext().getPackageName());
      i.putExtra(RecognizerIntent.EXTRA_MAX_RESULTS, 5);
      i.putExtra(RecognizerIntent.EXTRA_PARTIAL_RESULTS, true);
      recognizer.startListening(i);
    } catch (RuntimeException e) {
      finish(null, "unavailable");
    }
  }

  private void finish(ArrayList<String> matches, String error) {
    PluginCall call = active;
    active = null;
    if (recognizer != null) {
      try {
        recognizer.cancel();
        recognizer.destroy();
      } catch (RuntimeException ignored) {}
      recognizer = null;
    }
    if (call != null) call.resolve(result(matches, error));
  }

  private static JSObject result(ArrayList<String> matches, String error) {
    JSObject r = new JSObject();
    r.put("matches", toArray(matches));
    if (error != null) r.put("error", error);
    return r;
  }

  private static JSArray toArray(ArrayList<String> matches) {
    JSArray arr = new JSArray();
    if (matches != null) for (String m : matches) arr.put(m);
    return arr;
  }

  private static String errorName(int code) {
    switch (code) {
      case SpeechRecognizer.ERROR_NO_MATCH:
      case SpeechRecognizer.ERROR_SPEECH_TIMEOUT:
        return "no-speech";
      case SpeechRecognizer.ERROR_INSUFFICIENT_PERMISSIONS:
        return "service-not-allowed";
      case SpeechRecognizer.ERROR_NETWORK:
      case SpeechRecognizer.ERROR_NETWORK_TIMEOUT:
      case SpeechRecognizer.ERROR_SERVER:
        return "network";
      default:
        return "error-" + code;
    }
  }

  private class Listener implements RecognitionListener {
    private final PluginCall call;

    Listener(PluginCall call) {
      this.call = call;
    }

    // 이미 끝난(취소된) 듣기에서 늦게 도착한 콜백은 무시합니다.
    private boolean stale() {
      return active != call;
    }

    @Override
    public void onReadyForSpeech(Bundle params) {
      if (!stale()) notifyListeners("ready", new JSObject());
    }

    @Override
    public void onPartialResults(Bundle b) {
      if (stale()) return;
      JSObject r = new JSObject();
      r.put("matches", toArray(b.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION)));
      notifyListeners("partial", r);
    }

    @Override
    public void onResults(Bundle b) {
      if (!stale()) finish(b.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION), null);
    }

    @Override
    public void onError(int code) {
      if (!stale()) finish(null, errorName(code));
    }

    @Override public void onBeginningOfSpeech() {}
    @Override public void onRmsChanged(float rmsdB) {}
    @Override public void onBufferReceived(byte[] buffer) {}
    @Override public void onEndOfSpeech() {}
    @Override public void onEvent(int eventType, Bundle params) {}
  }
}
