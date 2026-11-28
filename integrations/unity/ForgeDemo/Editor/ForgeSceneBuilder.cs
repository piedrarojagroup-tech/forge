using System;
using System.IO;
using System.Collections.Generic;
using UnityEditor;
using UnityEditor.SceneManagement;
using UnityEngine;
using UnityEngine.Rendering;

public static class ForgeSceneBuilder
{
    [Serializable] private class Section
    {
        public string name, master;
        public float originX, originY, originZ, yaw;
        public int color, slot;
        public float[] vertices, normals;
        public int[] indices;
    }
    [Serializable] private class Layout
    {
        public int version;
        public Section[] groups;
        public Color[] colors;
        public ForgeStop[] stops;
    }

    [MenuItem("FORGE/Open bundled demo")]
    public static void BuildBundled()
    {
        Build("Assets/ForgeDemo/Editor/layout.json");
    }

    [MenuItem("FORGE/Import playable layout")]
    public static void Import()
    {
        string path = EditorUtility.OpenFilePanel("FORGE layout", "", "json");
        if (path.Length > 0) Build(path);
    }

    public static void BuildFromEnvironment()
    {
        Build(Environment.GetEnvironmentVariable("FORGE_LAYOUT"));
    }

    private static Vector3[] Vectors(float[] values)
    {
        var result = new Vector3[values.Length/3];
        for (int i=0; i<result.Length; i++)
            result[i] = new Vector3(values[i*3], values[i*3+2], values[i*3+1]);
        return result;
    }

    private static void Build(string path)
    {
        Layout layout = JsonUtility.FromJson<Layout>(File.ReadAllText(path));
        if (layout.version != 1 || layout.stops.Length == 0 || layout.groups.Length == 0)
            throw new InvalidDataException("Invalid FORGE playable layout.");
        if (!Application.isBatchMode && !EditorSceneManager.SaveCurrentModifiedScenesIfUserWantsTo()) return;
        string folder = AssetDatabase.GenerateUniqueAssetPath("Assets/ForgePlayable");
        AssetDatabase.CreateFolder("Assets", Path.GetFileName(folder));
        var scene = EditorSceneManager.NewScene(NewSceneSetup.EmptyScene, NewSceneMode.Single);
        Shader shader = GraphicsSettings.currentRenderPipeline == null ? Shader.Find("Standard")
            : Shader.Find("Universal Render Pipeline/Lit") ?? Shader.Find("HDRP/Lit");
        if (shader == null) throw new InvalidOperationException("The render pipeline requires a supported Lit shader.");
        var materials = new Material[layout.colors.Length];
        for (int i=0; i<materials.Length; i++)
        {
            materials[i] = new Material(shader) { color = layout.colors[i] };
            AssetDatabase.CreateAsset(materials[i], $"{folder}/Swatch-{i}.mat");
        }
        var masters = new Dictionary<string, Mesh>();
        var placements = new Dictionary<string, Transform>();
        for (int i=0; i<layout.groups.Length; i++)
        {
            var section = layout.groups[i];
            bool reusable = !string.IsNullOrEmpty(section.master);
            string key = reusable ? $"{section.master}/{section.slot}" : $"section/{i}";
            Vector3 pivot = reusable ? new Vector3(section.originX, section.originZ, section.originY)
                                     : new Vector3(section.vertices[0], section.vertices[2], section.vertices[1]);
            Quaternion heading = Quaternion.Euler(0, -section.yaw, 0);
            if (!masters.TryGetValue(key, out var mesh))
            {
                var vertices = Vectors(section.vertices);
                var normals = Vectors(section.normals);
                var inverse = Quaternion.Inverse(heading);
                for (int v=0; v<vertices.Length; v++)
                {
                    vertices[v] = inverse * (vertices[v] - pivot);
                    normals[v] = inverse * normals[v];
                }
                mesh = new Mesh {name=key, indexFormat=IndexFormat.UInt32};
                mesh.vertices = vertices;
                mesh.triangles = section.indices;
                mesh.normals = normals;
                mesh.RecalculateBounds();
                AssetDatabase.CreateAsset(mesh, $"{folder}/Mesh-{i}.asset");
                masters.Add(key, mesh);
            }
            var actor = new GameObject(section.name);
            if (!placements.TryGetValue(section.name,out var placement))
            {
                placement = new GameObject(section.name).transform;
                placement.SetPositionAndRotation(pivot,heading);
                placements.Add(section.name,placement);
            }
            actor.transform.SetParent(placement,false);
            actor.transform.SetPositionAndRotation(pivot, heading);
            actor.AddComponent<MeshFilter>().sharedMesh = mesh;
            actor.AddComponent<MeshRenderer>().sharedMaterial = materials[section.color];
            actor.AddComponent<MeshCollider>().sharedMesh = mesh;
        }
        var light = new GameObject("Sun").AddComponent<Light>();
        light.type = LightType.Directional;
        light.transform.rotation = Quaternion.Euler(48, -36, 0);
        RenderSettings.ambientLight = new Color(.55f,.55f,.55f);
        var pawn = new GameObject("Investigator");
        pawn.layer = 2; // Ignore Raycast: verification traces should only hit scene geometry.
        var capsule = pawn.AddComponent<CharacterController>();
        capsule.height = 1.7f; capsule.radius = .24f; capsule.center = Vector3.up * .86f;
        pawn.transform.position = new Vector3(layout.stops[0].x, .08f, layout.stops[0].y-.8f);
        var camera = new GameObject("Eyes").AddComponent<Camera>();
        camera.tag = "MainCamera";
        camera.nearClipPlane = .05f;
        camera.transform.SetParent(pawn.transform, false);
        camera.transform.localPosition = Vector3.up * 1.55f;
        camera.gameObject.AddComponent<AudioListener>();
        pawn.AddComponent<ForgeInvestigation>().stops = layout.stops;
        if (!EditorSceneManager.SaveScene(scene, folder+"/Investigation.unity"))
            throw new IOException("Failed to save investigation scene.");
        AssetDatabase.SaveAssets();
        Debug.Log("FORGE saved " + folder+"/Investigation.unity");
    }
}
