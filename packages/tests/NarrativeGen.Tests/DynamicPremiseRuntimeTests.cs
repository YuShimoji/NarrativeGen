using System;
using System.Collections.Generic;
using System.IO;
using Newtonsoft.Json;
using Newtonsoft.Json.Linq;
using NUnit.Framework;
using NarrativeGen.Runtime;
using NarrativeGen.Serialization;

namespace NarrativeGen.Tests
{
    public class DynamicPremiseRuntimeTests
    {
        private static JArray FrameListToJArray(IEnumerable<ScreenFrame> frames)
        {
            var array = new JArray();
            foreach (var frame in frames)
            {
                array.Add(JToken.Parse(frame.ToJson()));
            }
            return array;
        }

        [Test]
        [TestCase("cheeseburger-weight", new[] { "look_detective_a", "verify_detective_a" })]
        [TestCase("brass-weight", new[] { "look_baker", "tell_baker_clerk", "look_clerk", "verify_baker" })]
        [TestCase("sandstone-expedition", new[] { "bridge__look_surveyor_ren", "bridge__verify_surveyor_ren", "go_alcove", "alcove__look_surveyor_ren", "alcove__verify_surveyor_ren" })]
        public void PremiseStoryGenerator_MatchesTypeScriptScreenFrames(string name, string[] path)
        {
            var dir = TestContext.CurrentContext.TestDirectory;
            var premiseJson = File.ReadAllText(Path.Combine(dir, "Premises", name + ".json"));
            var premise = JsonConvert.DeserializeObject<StoryPremise>(premiseJson, JsonSettings.Create())!;
            var generated = PremiseStoryGenerator.GenerateStory(premise);

            var expectedDoc = JObject.Parse(File.ReadAllText(Path.Combine(dir, "ScreenFrames", name + ".json")));
            var expectedFrames = (JArray)expectedDoc["frames"]!;

            var builder = new ScreenFrameBuilder(generated.Model);
            var actualFrames = new List<ScreenFrame> { builder.Current };
            foreach (var cid in path)
            {
                actualFrames.Add(builder.Choose(cid));
            }
            var actualArray = FrameListToJArray(actualFrames);

            Assert.That(actualArray.Count, Is.EqualTo(expectedFrames.Count));
            Assert.That(actualArray.ToString(), Does.Not.Contain("{@"));
            for (var i = 0; i < expectedFrames.Count; i++)
            {
                Assert.That(
                    JToken.DeepEquals(actualArray[i], expectedFrames[i]),
                    Is.True,
                    $"{name} frame[{i}] mismatch.\nExpected: {expectedFrames[i]}\nActual: {actualArray[i]}");
            }
            if (name == "sandstone-expedition")
            {
                var probSum = 0.0;
                foreach (var e in generated.Derivation.Endings) probSum += e.Probability;
                Assert.That(probSum, Is.EqualTo(1.0).Within(0.01));
            }
        }

        [Test]
        public void LexiconRepetitionAvoidance_And_EntityTildeTracking_WorkAcrossSteps()
        {
            const string modelJson = """
            {
              "modelType": "adventure-playthrough",
              "startNode": "n1",
              "paraphraseLexicon": {
                "greeting": ["やあ", "おはよう"]
              },
              "entities": {
                "rock": {
                  "id": "rock",
                  "name": "砂岩",
                  "properties": {
                    "hardness": { "key": "hardness", "type": "number", "defaultValue": 4 },
                    "color": { "key": "color", "type": "string", "defaultValue": "red" }
                  }
                }
              },
              "nodes": {
                "n1": {
                  "id": "n1",
                  "text": "{@greeting}。[rock~]",
                  "choices": [{ "id": "next", "text": "進む", "target": "n2" }]
                },
                "n2": {
                  "id": "n2",
                  "text": "{@greeting}。[rock~]",
                  "choices": []
                }
              }
            }
            """;

            var model = Engine.LoadModel(modelJson);
            var builder = new ScreenFrameBuilder(model);
            var first = string.Join(" ", builder.Current.ParagraphTexts);
            var second = string.Join(" ", builder.Choose("next").ParagraphTexts);

            Assert.That(first, Does.Contain("やあ").Or.Contain("おはよう"));
            Assert.That(second, Does.Contain("やあ").Or.Contain("おはよう"));
            Assert.That(first, Is.Not.EqualTo(second));
        }
    }
}
