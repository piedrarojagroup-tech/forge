using System;
using System.Collections.Generic;
using UnityEngine;

[Serializable]
public class ForgeStop
{
    public string id, title, text;
    public float x, y, eyeHeight, targetX, targetY, targetZ;
    public string occluder;
}

[RequireComponent(typeof(CharacterController))]
public class ForgeInvestigation : MonoBehaviour
{
    public ForgeStop[] stops;
    private readonly HashSet<KeyCode> held = new HashSet<KeyCode>();
    private CharacterController mover;
    private int stage;
    private float verticalVelocity;
    private string discovery = "";
    private bool investigating;

    private void Awake() { mover = GetComponent<CharacterController>(); }
    private void OnApplicationFocus(bool hasFocus) { if (!hasFocus) held.Clear(); }
    private float Axis(KeyCode positive, KeyCode negative)
    {
        return (held.Contains(positive) ? 1 : 0) - (held.Contains(negative) ? 1 : 0);
    }

    private void Update()
    {
        float dt = Time.deltaTime;
        transform.Rotate(0, Axis(KeyCode.RightArrow, KeyCode.LeftArrow) * 95 * dt, 0);
        Vector3 direction = transform.forward * Axis(KeyCode.W, KeyCode.S)
                          + transform.right * Axis(KeyCode.D, KeyCode.A);
        verticalVelocity = mover.isGrounded ? -1.5f : Mathf.Max(-25, verticalVelocity - 9.81f * dt);
        mover.Move((Vector3.ClampMagnitude(direction, 1) * 2.8f + Vector3.up * verticalVelocity) * dt);
        if (investigating) { Interact(); investigating = false; }
    }

    private float Distance(ForgeStop s)
    {
        return Vector2.Distance(new Vector2(transform.position.x, transform.position.z), new Vector2(s.x, s.y));
    }

    private void Interact()
    {
        if (stage >= stops.Length || Distance(stops[stage]) > 2f) return;
        ForgeStop stop = stops[stage];
        if (!string.IsNullOrEmpty(stop.occluder))
        {
            var eye = new Vector3(stop.x, stop.eyeHeight, stop.y);
            var ray = new Vector3(stop.targetX, stop.targetZ, stop.targetY) - eye;
            if (!Physics.Raycast(eye, ray.normalized, out RaycastHit hit, ray.magnitude, ~(1 << 2))
                || !hit.collider.name.StartsWith(stop.occluder, StringComparison.Ordinal))
            {
                discovery = "这个站位的视线还不能证实车夫说错了。";
                return;
            }
            transform.rotation = Quaternion.LookRotation(Vector3.ProjectOnPlane(ray, Vector3.up));
        }
        discovery = stop.text;
        stage++;
    }

    private void OnGUI()
    {
        Event e = Event.current;
        if (e.type == EventType.KeyDown)
        {
            if (held.Add(e.keyCode) && e.keyCode == KeyCode.E) investigating = true;
        }
        else if (e.type == EventType.KeyUp) held.Remove(e.keyCode);
        GUILayout.BeginArea(new Rect(15, 15, Mathf.Min(Screen.width - 30, 520), 180), GUI.skin.box);
        GUILayout.Label("FORGE   WASD 移动   ← → 转向   E 调查");
        if (stage < stops.Length)
        {
            ForgeStop s = stops[stage];
            GUILayout.Label($"{stage+1}/{stops.Length}   {s.title}   {Distance(s):0.0} m");
            if (Distance(s) <= 2f && GUILayout.Button("调查 / Inspect")) investigating = true;
        }
        else GUILayout.Label("完成 / Investigation complete");
        if (!string.IsNullOrEmpty(discovery)) GUILayout.Label(discovery);
        GUILayout.EndArea();
    }
}
