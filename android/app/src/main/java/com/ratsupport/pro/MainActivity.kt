package com.ratsupport.pro

import android.app.Activity
import android.os.Bundle
import android.os.BatteryManager
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.os.Build
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.URL
import java.util.concurrent.Executors

class MainActivity : ComponentActivity() {

    private val executor = Executors.newSingleThreadExecutor()

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)

        val prefs = getSharedPreferences("ratsupport", MODE_PRIVATE)

        setContent {
            var server by remember {
                mutableStateOf("http://127.0.0.1:8080")
            }
            var code by remember { mutableStateOf("") }
            var consent by remember { mutableStateOf(false) }
            var status by remember {
                mutableStateOf(
                    if (prefs.contains("deviceToken"))
                        "Previously enrolled. Check connection."
                    else "Not enrolled"
                )
            }
            var connected by remember {
                mutableStateOf(prefs.contains("deviceToken"))
            }

            MaterialTheme(
                colorScheme = darkColorScheme(
                    primary = Color(0xFF16B994),
                    background = Color(0xFF0B1020),
                    surface = Color(0xFF151F34)
                )
            ) {
                Surface(
                    modifier = Modifier.fillMaxSize(),
                    color = MaterialTheme.colorScheme.background
                ) {
                    Column(
                        modifier = Modifier
                            .fillMaxSize()
                            .padding(24.dp),
                        verticalArrangement = Arrangement.spacedBy(16.dp)
                    ) {
                        Text(
                            "RatSupport Pro",
                            style = MaterialTheme.typography.headlineMedium,
                            color = Color(0xFF36D6AD)
                        )

                        Text(
                            "Authorized Device Enrollment",
                            color = Color.White
                        )

                        OutlinedTextField(
                            value = server,
                            onValueChange = { server = it },
                            label = { Text("Server URL") },
                            modifier = Modifier.fillMaxWidth(),
                            singleLine = true
                        )

                        OutlinedTextField(
                            value = code,
                            onValueChange = {
                                if (it.length <= 6 && it.all(Char::isDigit)) {
                                    code = it
                                }
                            },
                            label = { Text("6-digit pairing code") },
                            keyboardOptions = KeyboardOptions(
                                keyboardType = KeyboardType.Number
                            ),
                            modifier = Modifier.fillMaxWidth()
                        )

                        Row(
                            horizontalArrangement = Arrangement.spacedBy(8.dp)
                        ) {
                            Checkbox(
                                checked = consent,
                                onCheckedChange = { consent = it }
                            )

                            Text(
                                "I authorize this device to enroll and share basic device health information.",
                                color = Color.White,
                                modifier = Modifier.weight(1f)
                            )
                        }

                        Button(
                            modifier = Modifier.fillMaxWidth(),
                            enabled = consent && code.length == 6,
                            onClick = {
                                status = "Connecting..."

                                executor.execute {
                                    try {
                                        val result = request(
                                            server.trimEnd('/') + "/api/device/pair",
                                            JSONObject()
                                                .put("code", code)
                                                .put("name", Build.DEVICE)
                                                .put("model", Build.MODEL)
                                                .put("consent", true)
                                        )

                                        val deviceToken =
                                            result.getString("deviceToken")

                                        prefs.edit()
                                            .putString("deviceToken", deviceToken)
                                            .putString("server", server.trimEnd('/'))
                                            .apply()

                                        runOnUiThread {
                                            connected = true
                                            status = "Successfully enrolled"
                                            code = ""
                                        }
                                    } catch (e: Exception) {
                                        runOnUiThread {
                                            status = "Enrollment failed: ${e.message}"
                                        }
                                    }
                                }
                            }
                        ) {
                            Text("Enroll this device")
                        }

                        Button(
                            modifier = Modifier.fillMaxWidth(),
                            enabled = connected,
                            onClick = {
                                status = "Sending health report..."

                                executor.execute {
                                    try {
                                        val token = prefs.getString(
                                            "deviceToken", ""
                                        ) ?: ""

                                        val savedServer = prefs.getString(
                                            "server", server.trimEnd('/')
                                        ) ?: server.trimEnd('/')

                                        val batteryIntent =
                                            registerReceiver(
                                                null,
                                                IntentFilter(
                                                    Intent.ACTION_BATTERY_CHANGED
                                                )
                                            )

                                        val level = batteryIntent?.getIntExtra(
                                            BatteryManager.EXTRA_LEVEL, -1
                                        ) ?: -1

                                        val scale = batteryIntent?.getIntExtra(
                                            BatteryManager.EXTRA_SCALE, 100
                                        ) ?: 100

                                        val percent = if (level >= 0 && scale > 0) {
                                            level * 100 / scale
                                        } else 0

                                        val charging = batteryIntent?.getIntExtra(
                                            BatteryManager.EXTRA_STATUS, -1
                                        ) == BatteryManager.BATTERY_STATUS_CHARGING

                                        val body = JSONObject()
                                            .put("battery", percent)
                                            .put("charging", charging)
                                            .put("appVersion", "1.0.0")

                                        request(
                                            "$savedServer/api/device/heartbeat",
                                            body,
                                            token
                                        )

                                        runOnUiThread {
                                            status = "Health report sent successfully"
                                        }
                                    } catch (e: Exception) {
                                        runOnUiThread {
                                            status = "Report failed: ${e.message}"
                                        }
                                    }
                                }
                            }
                        ) {
                            Text("Send device health")
                        }

                        OutlinedButton(
                            modifier = Modifier.fillMaxWidth(),
                            onClick = {
                                prefs.edit().clear().apply()
                                connected = false
                                status = "Local enrollment credentials cleared"
                            }
                        ) {
                            Text("Disconnect and clear local credentials")
                        }

                        HorizontalDivider(color = Color.DarkGray)

                        Text("Connection status", color = Color.Gray)
                        Text(status, color = Color(0xFF36D6AD))
                    }
                }
            }
        }
    }

    private fun request(
        address: String,
        body: JSONObject,
        auth: String? = null
    ): JSONObject {

        val connection = URL(address).openConnection() as HttpURLConnection

        try {
            connection.requestMethod = "POST"
            connection.connectTimeout = 10000
            connection.readTimeout = 10000
            connection.doOutput = true
            connection.setRequestProperty(
                "Content-Type", "application/json"
            )

            if (!auth.isNullOrEmpty()) {
                connection.setRequestProperty(
                    "Authorization", "Bearer $auth"
                )
            }

            connection.outputStream.use {
                it.write(body.toString().toByteArray(Charsets.UTF_8))
            }

            val stream = if (connection.responseCode in 200..299) {
                connection.inputStream
            } else {
                connection.errorStream
            }

            val response = stream.bufferedReader().use { it.readText() }

            if (connection.responseCode !in 200..299) {
                throw Exception(response)
            }

            return JSONObject(response)
        } finally {
            connection.disconnect()
        }
    }

    override fun onDestroy() {
        executor.shutdown()
        super.onDestroy()
    }
}
