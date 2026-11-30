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
        [TestCase("canyon-traverse-survey", new[] { "bridge_scan__look_pilot_ren", "bridge_scan__verify_pilot_ren", "go_wind_gorge", "wind_gorge__look_pilot_ren", "wind_gorge__verify_pilot_ren", "go_relay_post", "relay_post__look_pilot_ren", "relay_post__verify_pilot_ren" })]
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

        [Test]
        public void RegenerateWithExpression_PreservesLexiconTemplatesAndDescriptions()
        {
            var dir = TestContext.CurrentContext.TestDirectory;
            var premiseJson = File.ReadAllText(Path.Combine(dir, "Premises", "canyon-traverse-survey.json"));
            var premise = PremiseStoryGenerator.FromJson(premiseJson);
            var initial = PremiseStoryGenerator.GenerateStory(premise);

            initial.Model.ParaphraseLexicon!["gorge_gust"] = new List<ParaphraseVariant>
            {
                new() { Text = "C#で保持された突風文" }
            };
            initial.Model.ConversationTemplates!.Add(new ConversationTemplate
            {
                Id = "csharp_authored_tpl",
                Trigger = new TemplateTrigger(),
                Text = "C#追記: {@gorge_gust}",
                InsertContext = "append",
                Priority = 90,
                MaxUses = 1,
            });
            initial.Model.Entities!["gorge_windwall"].Description = "C#改訂済みの説明";

            var updated = PremiseStoryGenerator.FromJson(premiseJson);
            updated.Entities["bridge_barometer"].Properties!["pressure_drop"].DefaultValue = 22.0;

            var rebuilt = PremiseStoryGenerator.RegenerateWithExpression(updated, initial.Model);
            Assert.That(rebuilt.Model.Entities!["bridge_barometer"].Properties!["pressure_drop"].DefaultValue, Is.EqualTo(22.0));
            Assert.That(rebuilt.Model.ParaphraseLexicon!["gorge_gust"][0].Text, Is.EqualTo("C#で保持された突風文"));
            Assert.That(rebuilt.Model.ConversationTemplates!.Exists(t => t.Id == "csharp_authored_tpl"), Is.True);
            Assert.That(rebuilt.Model.Entities!["gorge_windwall"].Description, Is.EqualTo("C#改訂済みの説明"));
        }
    }
}
