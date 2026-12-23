package io.github.julsahn.mood;

import android.app.Activity;
import android.os.Bundle;
import android.widget.TextView;

public class PrivacyActivity extends Activity {
    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        TextView text = new TextView(this);
        int pad = Math.round(24 * getResources().getDisplayMetrics().density);
        text.setPadding(pad, pad, pad, pad);
        text.setTextSize(17);
        text.setText(R.string.privacy_text);
        setContentView(text);
    }
}
